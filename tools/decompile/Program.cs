using ValveResourceFormat;
using ValveResourceFormat.IO;
// usage: dec <inDir> <outDir>
var inDir = Path.GetFullPath(args[0]); var outDir = Path.GetFullPath(args[1]);
int bad = 0;
foreach (var f in Directory.EnumerateFiles(inDir, "*_c", SearchOption.AllDirectories)) {
    var rel = Path.GetRelativePath(inDir, f); var dst = Path.Combine(outDir, rel[..^2]);
    Directory.CreateDirectory(Path.GetDirectoryName(dst));
    try {
        using var r = new Resource(); r.Read(f);
        Console.WriteLine($"{rel} v{r.Version} blocks: " + string.Join(" ", r.Blocks.Select(b => $"{b.Type}:{b.Size}")));
        using var c = FileExtract.Extract(r, new NullFileLoader());
        File.WriteAllBytes(dst, c.Data ?? Array.Empty<byte>());
        foreach (var b in r.Blocks) if (b.Type.ToString() is "LaCo" or "RED2") File.WriteAllText(dst + "." + b.Type + ".txt", b.ToString());
    } catch (Exception e) { bad++; Console.WriteLine($"FAIL {rel}: {e.GetType().Name} {e.Message}"); }
}
return bad;
