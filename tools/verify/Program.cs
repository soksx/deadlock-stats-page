using SteamDatabase.ValvePak;
using var p = new Package(); p.Read(args[0]); p.VerifyHashes(); int n = 0;
foreach (var e in p.Entries.Values.SelectMany(x => x)) {
    p.ReadEntry(e, out var d, true); // validates CRC
    if (!d.AsSpan().SequenceEqual(File.ReadAllBytes(Path.Combine(args[1], e.GetFullPath())))) throw new Exception("content differs: " + e.GetFullPath());
    Console.WriteLine($"  ok {d.Length} {e.GetFullPath()}"); n++;
}
var want = Directory.GetFiles(args[1], "*", SearchOption.AllDirectories).Length;
if (n != want) throw new Exception($"{n} entries, expected {want}");
Console.WriteLine($"VPK v{p.Version}: hashes and {n} files verified");
