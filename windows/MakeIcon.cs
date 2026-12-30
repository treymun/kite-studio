using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

internal static class MakeIcon
{
    private static byte[] Render(int size)
    {
        using (var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bmp))
        using (var bg = new GraphicsPath())
        using (var ink = new SolidBrush(Color.FromArgb(33, 38, 51)))
        using (var dark = new SolidBrush(Color.FromArgb(203, 60, 22)))
        using (var orange = new SolidBrush(Color.FromArgb(245, 99, 50)))
        using (var side = new SolidBrush(Color.FromArgb(255, 121, 68)))
        using (var glow = new SolidBrush(Color.FromArgb(255, 153, 96)))
        using (var stringPen = new Pen(Color.FromArgb(255, 98, 55), 12))
        using (var png = new MemoryStream())
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.ScaleTransform(size / 256f, size / 256f);
            bg.AddArc(6,6,106,106,180,90);
            bg.AddArc(144,6,106,106,270,90);
            bg.AddArc(144,144,106,106,0,90);
            bg.AddArc(6,144,106,106,90,90);
            bg.CloseFigure();
            g.FillPath(ink, bg);
            stringPen.StartCap = stringPen.EndCap = LineCap.Round;
            // Match the folded kite in web/kite.svg.
            g.DrawBezier(stringPen, 88, 158, 58, 163, 108, 208, 48, 213);
            var tip = new Point(193, 43);
            var left = new Point(43, 103);
            var right = new Point(213, 143);
            var basePt = new Point(88, 178);
            var center = new Point(123, 123);
            g.FillPolygon(orange, new [] { tip, right, basePt, left });
            g.FillPolygon(glow, new [] { tip, left, center });
            g.FillPolygon(side, new [] { left, basePt, center });
            g.FillPolygon(dark, new [] { right, basePt, center });
            bmp.Save(png, ImageFormat.Png);
            return png.ToArray();
        }
    }

    public static void Main(string[] args)
    {
        int[] sizes = {16, 20, 24, 32, 40, 48, 64, 96, 128, 256};
        var entries = Array.ConvertAll(sizes, Render);
        using (var writer = new BinaryWriter(File.Create(args[0])))
        {
            writer.Write((short)0);
            writer.Write((short)1);
            writer.Write((short)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < entries.Length; ++i)
            {
                writer.Write((byte)sizes[i]);
                writer.Write((byte)sizes[i]);
                writer.Write((short)0);
                writer.Write((short)1);
                writer.Write((short)32);
                writer.Write(entries[i].Length);
                writer.Write(offset);
                offset += entries[i].Length;
            }
            foreach (byte[] png in entries) writer.Write(png);
        }
    }
}
