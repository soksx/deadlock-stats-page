// Adds the mod's panels to the game's compiled layouts and packages its scripts and styles:
//   graft <gameDir> <srcDir> <outDir>
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using ValveKeyValue;
using ValveResourceFormat;
using ValveResourceFormat.ResourceTypes;
using ValveResourceFormat.Serialization.KeyValues;

string game = args[0], src = args[1], output = args[2];
const string Style = "panorama/styles/see_stats.vcss";

// ---- the layout tree: a node with one child stores it as "child", several as "vecChildren" ----
string Text(KVObject n, string k) => n.IsCollection && n.TryGetValue(k, out var v) ? v.ToString() : "";
List<KVObject> Kids(KVObject n) => !n.IsCollection ? [] : n.TryGetValue("vecChildren", out var v) ? v.Values.ToList() : n.TryGetValue("child", out var c) && c.IsCollection ? [c] : [];
void SetKids(KVObject n, List<KVObject> kids) {
    n.Remove("vecChildren"); n.Remove("child");
    if (kids.Count == 1) n.Add("child", kids[0]); else if (kids.Count > 1) n.Add("vecChildren", KVObject.Array(kids));
}
KVObject Node(string type, string name, List<KVObject> kids) {
    var n = KVObject.Collection(); n.Add("eType", new KVObject(type));
    if (name != null) n.Add("name", new KVObject(name));
    SetKids(n, kids); return n;
}
bool Is(KVObject n, string type) => Text(n, "eType") == type;
string Id(KVObject n) => Kids(n).Where(a => Is(a, "PANEL_ATTRIBUTE") && Text(a, "name") == "id").Select(a => Text(a["child"], "name")).FirstOrDefault("");
KVObject Find(KVObject n, Func<KVObject, bool> test) => test(n) ? n : Kids(n).Select(k => Find(k, test)).FirstOrDefault(r => r != null);
KVObject Need(KVObject n, Func<KVObject, bool> test, string what) => Find(n, test) ?? throw new Exception("not found in the game's layout: " + what);
void Insert(KVObject parent, Func<KVObject, bool> after, IEnumerable<KVObject> add, string what) {
    var kids = Kids(parent); var at = after == null ? kids.Count - 1 : kids.FindIndex(k => after(k));
    if (after != null && at < 0) throw new Exception("not found in the game's layout: " + what);
    kids.InsertRange(at + 1, add); SetKids(parent, kids);
}
KVObject Panel(XElement e) => Node("PANEL", e.Name.LocalName, [
    .. e.Attributes().Select(a => Node("PANEL_ATTRIBUTE", a.Name.LocalName, [Node("PANEL_ATTRIBUTE_VALUE", a.Value, [])])),
    .. e.Elements().Select(Panel)]);
KVObject Include(string path) => Node("INCLUDE", null, [Node("REFERENCE_COMPILED", path + "_c", [])]);

void Save(Resource r, string path) {
    path = Path.Combine(output, path + "_c"); Directory.CreateDirectory(Path.GetDirectoryName(path));
    using var f = File.Create(path); r.Serialize(f); Console.WriteLine("ok " + Path.GetFileName(path));
}

foreach (var layout in XDocument.Load(src + "/layout.xml").Root.Elements("layout")) {
    var file = "panorama/layout/" + (string)layout.Attribute("file") + ".vxml";
    using var r = new Resource(); r.Read(game + "/" + file + "_c");
    var root = r.Blocks.OfType<BinaryKV3>().Single(b => b.Type == BlockType.LaCo).Data.Root["m_AST"]["m_pRoot"];
    Insert(Need(root, n => Is(n, "STYLES"), "styles"), null, [Include(Style)], null);
    if (layout.Attribute("script") is { } script) {
        if (Find(root, n => Is(n, "SCRIPTS")) != null) throw new Exception(file + " has its own scripts now");
        Insert(root, n => Is(n, "STYLES"), [Node("SCRIPTS", null, [Include($"panorama/scripts/{script.Value}.vjs")])], "styles");
    }
    foreach (var add in layout.Elements("insert")) {
        string into = (string)add.Attribute("into"), after = (string)add.Attribute("after");
        var parent = Need(root, n => Is(n, "PANEL") && (into[0] == '@' ? Text(n, "name") == into[1..] : Id(n) == into), into);
        Insert(parent, after == null ? null : n => Id(n) == after, add.Elements().Select(Panel), after);
    }
    var snippets = layout.Elements("snippet").Select(s => Node("SNIPPET", (string)s.Attribute("name"), s.Elements().Select(Panel).ToList())).ToList();
    if (snippets.Count > 0) Insert(Need(root, n => Is(n, "SNIPPETS"), "snippets"), null, snippets, null);
    Save(r, file);
}

// ---- scripts and styles: a resource with the source text and the compiler's bookkeeping ----
void Package(ResourceType type, ushort version, byte[] data, string path, string source, string compiler, string compilerName, int compilerVersion) {
    KVObject Obj(params (string, KVObject)[] items) { var o = KVObject.Collection(); foreach (var (k, v) in items) o.Add(k, v); return o; }
    KVObject List(params KVObject[] items) => KVObject.Array(items.ToList());
    KVObject Input(string file, bool exists) => Obj(("m_RelativeFilename", new(file)), ("m_SearchPath", new("citadel_addons/see_stats")), ("m_nFileCRC", new(0)), ("m_bOptional", new(!exists)), ("m_bFileExists", new(exists)), ("m_bIsGameFile", new(false)));
    KVObject Compiler(string name, int v) => Obj(("m_String", new(name)), ("m_CompilerIdentifier", new(compiler)), ("m_nFingerprint", new(v)), ("m_nUserData", new(0)));
    var info = Obj(
        ("m_InputDependencies", List(Input(source, true), Input(path, false))), ("m_AdditionalInputDependencies", List()),
        ("m_ArgumentDependencies", List(Obj(("m_ParameterName", new("___OverrideInputData___")), ("m_ParameterType", new("BinaryBlobArg")), ("m_nFingerprint", new(0)), ("m_nFingerprintDefault", new(0))))),
        ("m_SpecialDependencies", List(Compiler(compilerName, compilerVersion), Compiler("Panorama Preprocessor Presence/Version", 0))),
        ("m_SpecialInputDependencies", List()), ("m_AdditionalRelatedFiles", List()), ("m_ChildResourceList", List()), ("m_WeakReferenceList", List()),
        ("m_SearchableUserData", Obj(("IsChildResource", new(0)))));
    using var r = new Resource(type, version);
    r.Blocks.Add(new BinaryKV3(info, KV3IDLookup.Get("generic"), BlockType.RED2) { Resource = r, SerializationVersion = 5, SerializationCompressionMethod = KV3BinaryCompressionMethod.Lz4 });
    r.Blocks.Add(new Panorama(data, []) { Resource = r });
    Save(r, path);
}
byte[] Read(string file) => File.ReadAllBytes(src + "/" + file);
foreach (var name in new[] { "see_stats", "see_stats_menu" })
    Package(ResourceType.PanoramaScript, 4, Read(name + ".js"), $"panorama/scripts/{name}.vjs", $"panorama/scripts/{name}.js", "CompileJavaScript", "JavaScript Compiler Version", 4);
var css = Regex.Replace(Encoding.UTF8.GetString(Read("see_stats.css")), @"/\*.*?\*/|\r", "", RegexOptions.Singleline).Trim() + "\n";
Package(ResourceType.PanoramaStyle, 3, Encoding.UTF8.GetBytes(css), Style, Style.Replace(".vcss", ".css"), "CompilePanorama", "Panorama Style Compiler Version", 11);
