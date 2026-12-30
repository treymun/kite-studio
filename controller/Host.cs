using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Reflection;
using System.Diagnostics;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Threading;

[assembly: AssemblyTitle("Kite Host")]
[assembly: AssemblyProduct("Kite Studio")]
[assembly: AssemblyDescription("Host an independent Kite Studio workspace")]
[assembly: AssemblyVersion("0.5.0.0")]

internal class Settings {
    public string provider = "openai";
    public string model = "gpt-5.4-mini";
    public string effort = "default";
    public bool allowEffort = false;
    public string key = "";
    public string artKey = "";
    public int daily = 30;
    public bool remote = false;
    public Settings Copy(){return (Settings)MemberwiseClone();}
    public static byte[] Seal(Settings s) {
        byte[] bytes=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(s));
        try { return ProtectedData.Protect(bytes,null,DataProtectionScope.CurrentUser); }
        finally { Array.Clear(bytes,0,bytes.Length); }
    }
    public static Settings Unseal(byte[] data) {
        byte[] bytes=ProtectedData.Unprotect(data,null,DataProtectionScope.CurrentUser);
        try { return new JavaScriptSerializer().Deserialize<Settings>(Encoding.UTF8.GetString(bytes)); }
        finally { Array.Clear(bytes,0,bytes.Length); }
    }
}

// A generic local build must never load, replace or erase the remote host's
// saved provider. A configured host can still deliberately run in local mode.
internal sealed class Profile {
    internal readonly bool LocalOnly;
    readonly bool simulated;
    readonly string folder;
    Settings sample;
    internal Profile(bool localOnly,bool test){
        LocalOnly=localOnly;simulated=test;
        if(!test)folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Kite Studio","Host");
    }
    internal string SettingsName{get{return LocalOnly?"settings.local.dpapi":"settings.dpapi";}}
    internal string AppearanceName{get{return LocalOnly?"appearance.local.txt":"appearance.txt";}}
    internal string AppearancePath{get{return Path.Combine(folder,AppearanceName);}}
    string PathName{get{return Path.Combine(folder,SettingsName);}}
    internal bool Exists{get{return simulated?sample!=null:File.Exists(PathName);}}
    internal Settings Load(){return simulated?sample.Copy():Settings.Unseal(File.ReadAllBytes(PathName));}
    internal void Store(Settings value){
        if(simulated){sample=value==null?null:value.Copy();return;}
        string path=PathName;
        if(value==null){if(File.Exists(path))File.Delete(path);return;}
        Directory.CreateDirectory(folder);
        string temp=path+"."+Guid.NewGuid().ToString("N");
        try{
            File.WriteAllBytes(temp,Settings.Seal(value));
            if(File.Exists(path))File.Replace(temp,path,null);
            else File.Move(temp,path);
        }finally{
            try{File.Delete(temp);}catch(IOException){}catch(UnauthorizedAccessException){}
        }
    }
}

// Associate the new process with an unnamed kill-on-close job before sending
// any configuration. This covers crashes as well as normal, graceful shutdown.
internal sealed class Family : IDisposable {
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr data,uint length);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool CloseHandle(IntPtr handle);
    private IntPtr handle;
    public Family(Process child) {
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION on 64-bit Windows.
        handle=CreateJobObject(IntPtr.Zero,null);
        byte[] bytes=new byte[144];
        Buffer.BlockCopy(BitConverter.GetBytes(0x2000),0,bytes,16,4);
        var p=Marshal.AllocHGlobal(bytes.Length);
        try{
            Marshal.Copy(bytes,0,p,bytes.Length);
            if(handle==IntPtr.Zero || !SetInformationJobObject(handle,9,p,(uint)bytes.Length)
                || !AssignProcessToJobObject(handle,child.Handle)) {
                Dispose();
                throw new InvalidOperationException("Could not supervise host services.");
            }
        } finally {Marshal.FreeHGlobal(p);}
    }
    public void Dispose() { if(handle!=IntPtr.Zero){CloseHandle(handle);handle=IntPtr.Zero;} }
}

internal class HostWindow : Form {

    // One controller window per process. Keep the scene preference independent
    // from the protected credentials so a demo can change appearance safely.
    static readonly string[] scenes={"Dusk","Aurora","Dawn"};
    static readonly Color ink=Color.FromArgb(252,249,245), green=Color.FromArgb(119,232,193);
    static readonly Color[][] colors={
        Palette("C0C1DB FF885A 412A31 10111B 383B56 1B1D30 121422 A1A4C2 484C6A 2B2E48 C8B0FF 211E3D FFA476"),
        Palette("B8D5DF 6FE3C5 1B4245 09151F 27495C 122835 0C1C29 9DBCCD 375C71 1F3A4C 91CEFF 0C3045 94F7DC"),
        Palette("E3C6D8 FFA278 502E40 1D1423 54374F 302032 201625 C7A6BD 694962 462F4A F5A4C8 45223C FFB88E")
    };
    static Color[] Palette(string s){
        return Array.ConvertAll(s.Split(' '),value=>ColorTranslator.FromHtml("#"+value));
    }
    static int scene;
    static Color muted{get{return colors[scene][0];}}
    static Color orange{get{return colors[scene][1];}}
    static Color tint{get{return colors[scene][2];}}
    static Color paper{get{return colors[scene][3];}}
    static Color edge{get{return colors[scene][4];}}
    static Color panel{get{return colors[scene][5];}}
    static Color input{get{return colors[scene][6];}}
    static Color dim{get{return colors[scene][7];}}
    static Color line{get{return colors[scene][8];}}
    static Color soft{get{return colors[scene][9];}}
    static Color lilac{get{return colors[scene][10];}}
    static Color dusk{get{return colors[scene][11];}}
    static Color pinInk{get{return colors[scene][12];}}
    static Color Blend(Color a,Color b,float ratio) {
        return Color.FromArgb((int)(a.R+(b.R-a.R)*ratio),(int)(a.G+(b.G-a.G)*ratio),(int)(a.B+(b.B-a.B)*ratio));
    }
    readonly Profile profile;
    static int ReadScene(string path) {
        try{
            var f=new FileInfo(path);
            if(f.Exists && f.Length<64)return Math.Max(0,Array.IndexOf(scenes,File.ReadAllText(path).Trim()));
        }catch(IOException){}catch(UnauthorizedAccessException){}
        return 0;
    }
    static void WriteScene(string path,int index) {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path,scenes[index],Encoding.UTF8);
    }
    static Color Recolor(Color c,int previous){
        int i=Array.IndexOf(colors[previous],c);
        return i>=0?colors[scene][i]:c;
    }
    static void Relight(Control c,int previous){
        if(c.BackColor!=Color.Transparent)c.BackColor=Recolor(c.BackColor,previous);
        c.ForeColor=Recolor(c.ForeColor,previous);
        var tile=c as Surface;
        if(tile!=null){tile.Border=Recolor(tile.Border,previous);tile.Outside=Recolor(tile.Outside,previous);}
        // Do not poke undocumented editor/spinner subcontrols in native fields.
        if(c is Panel || c is Form)foreach(Control child in c.Controls)Relight(child,previous);
        c.Invalidate();
    }
    void SetScene(int index){
        if(index==scene||index<0||index>=scenes.Length)return;
        int previous=scene;scene=index;
        sky.ClearScene();
        Relight(this,previous);
        RefreshButtons();SetPinText();
        if(!testing){
            try{WriteScene(profile.AppearancePath,scene);}
            catch(IOException){SetStatus("This scene is active for this session. The preference could not be saved.",true);}
            catch(UnauthorizedAccessException){SetStatus("This scene is active for this session. The preference could not be saved.",true);}
        }
    }
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int length);
    [DllImport("uxtheme.dll",CharSet=CharSet.Unicode)]
    static extern int SetWindowTheme(IntPtr hwnd,string app,string parts);
    static void DarkTitle(Form form) {
        try {int v=1;DwmSetWindowAttribute(form.Handle,20,ref v,4);}catch(DllNotFoundException){}
    }
    static GraphicsPath Round(RectangleF r,float radius) {
        var path=new GraphicsPath();float s=Math.Min(Math.Min(r.Width,r.Height),radius*2);
        path.AddArc(r.X,r.Y,s,s,180,90);path.AddArc(r.Right-s,r.Y,s,s,270,90);
        path.AddArc(r.Right-s,r.Bottom-s,s,s,0,90);path.AddArc(r.X,r.Bottom-s,s,s,90,90);
        path.CloseFigure();return path;
    }
    static void Box(Graphics g,RectangleF r,float radius,Color fill,Color stroke) {
        g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var shape=Round(r,radius))
        using(var b=new SolidBrush(fill))
        using(var p=new Pen(stroke,1)){
            g.FillPath(b,shape);if(stroke.A>0)g.DrawPath(p,shape);
        }
    }
    static void Line(Graphics g,Color c,float width,params PointF[] points) {
        using(var p=new Pen(c,width)){p.StartCap=p.EndCap=LineCap.Round;p.LineJoin=LineJoin.Round;g.DrawLines(p,points);}
    }
    static void Kite(Graphics g,float x,float y,float size) {
        var state=g.Save();g.SmoothingMode=SmoothingMode.AntiAlias;
        g.TranslateTransform(x,y);g.ScaleTransform(size/40f,size/40f);
        var a=new PointF(3,14);var b=new PointF(33,2);var c=new PointF(37,22);
        var e=new PointF(12,29);var m=new PointF(19,18);
        using(var pen=new Pen(orange,2.3f)){
            pen.EndCap=LineCap.Round;g.DrawBezier(pen,12,25,6,26,16,35,4,36);
        }
        using(var brush=new SolidBrush(Color.FromArgb(249,97,47))){
            g.FillPolygon(brush,new[]{a,b,c,e});
            brush.Color=Color.FromArgb(255,169,116);g.FillPolygon(brush,new[]{a,b,m});
            brush.Color=Color.FromArgb(215,66,25);g.FillPolygon(brush,new[]{m,c,e});
            brush.Color=orange;g.FillPolygon(brush,new[]{e,m,a});
        }
        g.Restore(state);
    }
    static void Star(Graphics g,float x,float y,float r,Color c){
        using(var b=new SolidBrush(c))g.FillPolygon(b,new[]{
            new PointF(x-r,y),new PointF(x-r*.25f,y-r*.24f),new PointF(x,y-r*1.21f),
            new PointF(x+r*.25f,y-r*.24f),new PointF(x+r,y),new PointF(x+r*.25f,y+r*.24f),
            new PointF(x,y+r*1.21f),new PointF(x-r*.25f,y+r*.24f)});
    }
    static void ColorFade(Graphics g,RectangleF bounds,Color a,Color b,bool horizontal=false){
        using(var fill=new LinearGradientBrush(bounds,a,b,horizontal?LinearGradientMode.Horizontal:LinearGradientMode.Vertical))
            g.FillRectangle(fill,bounds);
    }
    // One cached panorama for the titlebar. The same scene appears in the client.
    // Draw it at the final monitor scale so GDI never resizes the artwork per label.
    class NightSky:Panel {
        Bitmap backdrop;
        public NightSky(){DoubleBuffered=true;BackColor=paper;}
        internal void ClearScene(){
            if(backdrop!=null){backdrop.Dispose();backdrop=null;}
            Invalidate(true);
        }
        protected override void OnResize(EventArgs e){
            ClearScene();
            base.OnResize(e);
        }
        protected override void Dispose(bool disposing){
            if(disposing&&backdrop!=null){backdrop.Dispose();backdrop=null;}
            base.Dispose(disposing);
        }
        protected override void OnPaint(PaintEventArgs e){
            if(Width<1||Height<1)return;
            if(backdrop==null){
                backdrop=new Bitmap(Width,Height);
                using(var g=Graphics.FromImage(backdrop)){
                    g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                    g.SmoothingMode=SmoothingMode.AntiAlias;
                    float w=Width,h=Height;
                    ColorFade(g,new RectangleF(0,0,w,h),dusk,paper);
                    string art=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"web",scenes[scene].ToLowerInvariant()+".png");
                    bool image=false;
                    try{
                        if(File.Exists(art))using(var landscape=Image.FromFile(art)){
                            float height=h*(w/h>7?1.38f:1.24f),width=height*landscape.Width/landscape.Height;
                            float left=w*(w/h>7?.386f:.36f),top=(h-height)*.46f;
                            // Preserve the fox and kite's proportions. Let the distant forest
                            // on the right extend to the window edge.
                            int seam=(int)Math.Round(left+width*.665f);
                            g.DrawImage(landscape,new RectangleF(left,top,seam-left,height),
                                new RectangleF(0,0,landscape.Width*.665f,landscape.Height),GraphicsUnit.Pixel);
                            g.DrawImage(landscape,new RectangleF(seam,top,w-seam,height),
                                new RectangleF(landscape.Width*.665f,0,landscape.Width*.335f,landscape.Height),GraphicsUnit.Pixel);
                            image=true;
                        }
                    }catch(ArgumentException){}catch(IOException){}catch(UnauthorizedAccessException){}catch(OutOfMemoryException){}
                    if(!image){
                        ColorFade(g,new RectangleF(0,0,w,h),dusk,Blend(dusk,orange,.44f));
                        for(int i=0;i<3;i++){
                            var ridge=new List<PointF>();
                            ridge.Add(new PointF(0,h));
                            for(float x=0;x<w+10;x+=7){
                                double n=Math.Sin(x/w*19+i*.9)+.52*Math.Sin(x/w*40-i)+.14*Math.Sin(x/w*116);
                                ridge.Add(new PointF(x,h*(.67f+i*.12f+(float)n*.06f)));
                            }
                            ridge.Add(new PointF(w,h));
                            using(var b=new SolidBrush(Color.FromArgb(82+i*60,paper)))g.FillPolygon(b,ridge.ToArray());
                        }
                        Kite(g,.73f*w,.15f*h,.37f*h);
                    }
                    using(var curtain=new LinearGradientBrush(new RectangleF(-1,0,w+2,h),paper,Color.Transparent,LinearGradientMode.Horizontal)){
                        curtain.InterpolationColors=new ColorBlend{
                            Positions=new[]{0f,w/h>7?.389f:.363f,.412f,w/h>7?.45f:.46f,.65f,.83f,1f},
                            Colors=new[]{Blend(dusk,paper,.48f),dusk,
                                Color.FromArgb(166,dusk),Color.FromArgb(0,dusk),Color.FromArgb(0,paper),
                                Color.FromArgb(111,paper),Color.FromArgb(210,paper)}};
                        g.FillRectangle(curtain,0,0,w,h);
                    }

                    using(var veil=new LinearGradientBrush(new RectangleF(0,0,w,h),Color.FromArgb(0,paper),paper,LinearGradientMode.Vertical)){
                        veil.InterpolationColors=new ColorBlend{
                            Positions=new[]{0f,.72f,.87f,.991f,1f},Colors=new[]{Color.FromArgb(0,paper),
                            Color.FromArgb(0,paper),Color.FromArgb(86,paper),paper,paper}};
                        g.FillRectangle(veil,0,0,w,h);
                    }
                }
            }
            e.Graphics.DrawImageUnscaled(backdrop,0,0);
            base.OnPaint(e);
        }
    }
    static void Glyph(Graphics g,string kind,float x,float y,float unit,Color color) {
        if(String.IsNullOrEmpty(kind))return;
        var prior=g.Save();g.TranslateTransform(x,y);g.ScaleTransform(unit,unit);
        g.SmoothingMode=SmoothingMode.AntiAlias;
        using(var pen=new Pen(color,1.5f)){
            pen.StartCap=pen.EndCap=LineCap.Round;pen.LineJoin=LineJoin.Round;
            if(kind=="tune"){
                g.DrawLine(pen,1,5,4,5);g.DrawEllipse(pen,4,3,4,4);g.DrawLine(pen,8,5,17,5);
                g.DrawLine(pen,1,13,10,13);g.DrawEllipse(pen,10,11,4,4);g.DrawLine(pen,14,13,17,13);
            }else if(kind=="link"){
                g.DrawArc(pen,1,7,10,10,14,243);g.DrawArc(pen,7,1,10,10,192,244);
                g.DrawLine(pen,6,12,12,6);
            }else if(kind=="key"){
                g.DrawEllipse(pen,1.4f,1.4f,8.3f,8.3f);g.DrawLine(pen,8.8f,8.8f,16.4f,16.4f);
                g.DrawLine(pen,11.4f,11.4f,14,8.8f);g.DrawLine(pen,14.3f,14.3f,16.4f,12.2f);
            }else if(kind=="picture"){
                using(var p=Round(new RectangleF(1.3f,2.1f,15.4f,13.8f),2.5f))g.DrawPath(pen,p);
                g.DrawEllipse(pen,4.3f,5,2.1f,2.1f);
                g.DrawLines(pen,new[]{new PointF(3.1f,15),new PointF(10,8),new PointF(16,14)});
            }else if(kind=="plug"){
                g.DrawLine(pen,1,15,4,12);g.DrawLine(pen,14,4,17,1);
                g.DrawArc(pen,2,7,9,9,50,180);g.DrawLine(pen,3.1f,8.4f,9.6f,14.9f);
                g.DrawArc(pen,7,2,9,9,230,180);g.DrawLine(pen,8.4f,3.1f,14.9f,9.6f);
            }else if(kind=="spark"){
                Star(g,6.9f,10.3f,6.4f,color);Star(g,14,3.7f,3.1f,color);Star(g,15,13,1.75f,color);
            }else if(kind=="terminal"){
                g.DrawLines(pen,new[]{new Point(2,4),new Point(7,9),new Point(2,14)});g.DrawLine(pen,9,14,16,14);
            }else if(kind=="pulse"){
                g.DrawLines(pen,new[]{new Point(1,9),new Point(5,9),new Point(7,3),new Point(11,15),new Point(13,9),new Point(17,9)});
            }else if(kind=="copy"){
                using(var p=Round(new RectangleF(6,6,10,10),2))g.DrawPath(pen,p);
                g.DrawLines(pen,new[]{new Point(2,12),new Point(2,2),new Point(12,2)});
            }else if(kind=="new"){
                g.DrawArc(pen,2,2,14,14,7,290);g.DrawLines(pen,new[]{new Point(15,1),new Point(15,6),new Point(10,6)});
            }else if(kind=="folder"){
                g.DrawPolygon(pen,new[]{new Point(1,3),new Point(7,3),new Point(9,5),new Point(17,5),new Point(17,15),new Point(1,15)});
                g.DrawLine(pen,2,8,16,8);
            }else if(kind=="monitor"){
                using(var p=Round(new RectangleF(1,2,16,11),2))g.DrawPath(pen,p);
                g.DrawLine(pen,9,13,9,16);g.DrawLine(pen,6,16,12,16);
            }else if(kind=="x"){
                g.DrawLine(pen,4,4,14,14);g.DrawLine(pen,14,4,4,14);
            }else if(kind=="stop"){
                using(var p=Round(new RectangleF(3,3,12,12),2))using(var b=new SolidBrush(color))g.FillPath(b,p);
            }else if(kind=="play"){
                using(var b=new SolidBrush(color))g.FillPolygon(b,new[]{new Point(4,2),new Point(15,9),new Point(4,16)});
            }
        }
        g.Restore(prior);
    }
    class Surface:Panel {
        internal float Unit;
        internal int Radius;
        internal Color Outside,Border;
        internal Surface(){DoubleBuffered=true;}
        protected override void OnPaint(PaintEventArgs e){
            Graphics g=e.Graphics;
            if(Outside!=Color.Transparent)g.Clear(Outside);
            Box(g,new RectangleF(.5f,.5f,Width-1,Height-1),Radius*Unit,BackColor==Color.Transparent?input:BackColor,Border);
            base.OnPaint(e);
        }
    }
    class TypeLabel:Label {
        internal bool Dot;
        internal float Unit;
        internal bool Plate;
        internal Color PlateColor;
        internal TypeLabel(){DoubleBuffered=true;}
        protected override void OnPaint(PaintEventArgs e){
            Graphics g=e.Graphics;
            Rectangle rect=ClientRectangle;
            if(Plate){
                // Keep the parent illustration visible around the status pill.
                Box(g,new RectangleF(.5f,.5f,Width-1,Height-1),Height/2f,PlateColor,Color.FromArgb(70,ForeColor));
            }
            if(Dot){
                g.SmoothingMode=SmoothingMode.AntiAlias;
                float sz=Unit*7; float pad=(Width-TextRenderer.MeasureText(Text,Font,Size.Empty,TextFormatFlags.NoPadding).Width-16*Unit)/2;
                using(var b=new SolidBrush(ForeColor))g.FillEllipse(b,pad,(Height-sz)/2,sz,sz);
                rect.X+=(int)(16*Unit);rect.Width-=rect.X;
            }
            var flags=TextFormatFlags.NoPrefix|TextFormatFlags.NoPadding|TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis;
            if(TextAlign==ContentAlignment.MiddleCenter)flags|=TextFormatFlags.HorizontalCenter;
            else if(TextAlign==ContentAlignment.MiddleRight)flags|=TextFormatFlags.Right;
            flags|=Height<Font.Height*1.8?TextFormatFlags.SingleLine:TextFormatFlags.WordBreak;
            TextRenderer.DrawText(g,Text,Font,rect,ForeColor,flags);
        }
    }
    class CodeLabel:TypeLabel{
        internal bool Empty;
        protected override void OnPaint(PaintEventArgs e){
            if(!Empty){base.OnPaint(e);return;}
            float u=Unit;
            e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;
            using(var brush=new SolidBrush(dim)){
                for(int i=0;i<4;i++)for(int n=0;n<4;n++)
                    e.Graphics.FillEllipse(brush,Width*.5f+((i-1.5f)*78f+(n-1.5f)*12f-2.5f)*u,Height*.5f-2.5f*u,5*u,5*u);
            }
        }
    }
    class KeyButton:Button {
        internal bool Bare,Primary;
        internal string Symbol;
        internal float Unit;
        bool hover,down;
        internal KeyButton(){DoubleBuffered=true;FlatStyle=FlatStyle.Flat;FlatAppearance.BorderSize=0;}
        protected override void OnMouseEnter(EventArgs e){base.OnMouseEnter(e);hover=true;Invalidate();}
        protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);hover=down=false;Invalidate();}
        protected override void OnMouseDown(MouseEventArgs e){base.OnMouseDown(e);down=true;Invalidate();}
        protected override void OnMouseUp(MouseEventArgs e){base.OnMouseUp(e);down=false;Invalidate();}
        protected override void OnPaint(PaintEventArgs ev){
            Graphics g=ev.Graphics;g.Clear(Parent.BackColor);
            bool hot=Enabled&&hover;
            Color fill=Primary?(down?Blend(orange,paper,.12f):hot?Blend(orange,ink,.22f):orange):
                hot?Blend(soft,muted,.15f):soft;
            if(!Enabled)fill=Blend(panel,soft,.44f);
            Color text=!Enabled?dim:Bare?ForeColor:Primary?paper:ink;
            if(!Bare||hot||Focused)
                Box(g,new RectangleF(.6f,.6f,Width-1.2f,Height-1.2f),8*Unit,Bare?soft:fill,
                    Focused?ink:Bare||Primary&&Enabled?Color.Transparent:Enabled?line:edge);


            Rectangle r=ClientRectangle;
            if(!String.IsNullOrEmpty(Symbol)){
                int width=TextRenderer.MeasureText(Text,Font,Size.Empty,TextFormatFlags.NoPadding).Width;
                Glyph(g,Symbol,(Width-width-24*Unit)/2,(Height-17*Unit)/2,.93f*Unit,text);
                r.X=(int)(24*Unit);r.Width-=r.X;
            }
            TextRenderer.DrawText(g,Text,Font,r,text,TextFormatFlags.NoPadding|TextFormatFlags.NoPrefix|TextFormatFlags.VerticalCenter|TextFormatFlags.HorizontalCenter|TextFormatFlags.SingleLine);
        }
    }
    class Switch:CheckBox {
        internal float Unit;
        internal Switch(){DoubleBuffered=true;Cursor=Cursors.Hand;}
        protected override void OnPaint(PaintEventArgs e){
            var g=e.Graphics;g.Clear(Parent.BackColor);float u=Unit;float y=(Height-19*u)/2;
            var c=Enabled?Checked?orange:line:Checked?Blend(panel,orange,.47f):edge;
            Box(g,new RectangleF(u,y,33*u,19*u),9.5f*u,c,Focused?ink:c);
            using(var brush=new SolidBrush(Enabled?Checked?paper:ink:muted))g.FillEllipse(brush,(Checked?18:4)*u,y+3*u,13*u,13*u);
            int indent=(int)(44*u);
            TextRenderer.DrawText(g,Text,Font,new Rectangle(indent,0,Width-indent,Height),Enabled?ink:muted,
                TextFormatFlags.NoPrefix|TextFormatFlags.NoPadding|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.EndEllipsis);
        }
    }
    class SelectBox:ComboBox {
        internal float Unit;
        internal SelectBox(){
            DrawMode=DrawMode.OwnerDrawFixed;FlatStyle=FlatStyle.Flat;DropDownStyle=ComboBoxStyle.DropDownList;
            BackColor=input;ForeColor=ink;
        }
        protected override void OnDrawItem(DrawItemEventArgs e){
            if(e.Index<0||e.Index>=Items.Count)return;
            bool selected=(e.State&DrawItemState.Selected)!=0;
            using(var b=new SolidBrush(selected?soft:input))e.Graphics.FillRectangle(b,e.Bounds);
            var rc=e.Bounds;rc.Inflate(-(int)Math.Round(6*Unit),0);
            TextRenderer.DrawText(e.Graphics,Items[e.Index].ToString(),Font,rc,ink,TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.NoPadding|TextFormatFlags.NoPrefix|TextFormatFlags.EndEllipsis);
        }
        protected override void WndProc(ref Message m){
            base.WndProc(ref m);
            if((m.Msg==0xF||m.Msg==0x318||m.Msg==0x317)&&IsHandleCreated){
                using(var g=m.Msg==0xF||m.WParam==IntPtr.Zero?Graphics.FromHwnd(Handle):Graphics.FromHdc(m.WParam)){
                    g.SmoothingMode=SmoothingMode.AntiAlias;
                    // The editable model picker owns a native child edit. Paint only
                    // its arrow so the caret and the selection remain visible.
                    if(DropDownStyle==ComboBoxStyle.DropDownList){
                        using(var b=new SolidBrush(input))g.FillRectangle(b,ClientRectangle);
                        var field=ClientRectangle;field.X+=(int)Math.Round(3*Unit);
                        TextRenderer.DrawText(g,Text,Font,field,Enabled?ink:muted,TextFormatFlags.NoPadding|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine);
                    }else{
                        int arrow=SystemInformation.VerticalScrollBarWidth+4;
                        using(var b=new SolidBrush(input))g.FillRectangle(b,Width-arrow,0,arrow,Height);
                    }
                    float x=Width-9*Unit,y=Height/2;
                    Line(g,muted,1.6f*Unit,new PointF(x-4*Unit,y-2*Unit),new PointF(x,y+2*Unit),new PointF(x+4*Unit,y-2*Unit));
                }
            }
        }
    }
    class ModelBox:SelectBox {
        internal ModelBox(){
            DropDownStyle=ComboBoxStyle.DropDown;
            MaxDropDownItems=8;
            MaxLength=129;
            AccessibleName="Model";
        }
        // Don't switch workspaces just because a wheel gesture passes over the field.
        protected override void OnMouseWheel(MouseEventArgs e){
            if(DroppedDown)base.OnMouseWheel(e);
            else if(e is HandledMouseEventArgs)((HandledMouseEventArgs)e).Handled=true;
        }
        internal void Populate(int index,string saved=null){
            BeginUpdate();
            try{
                Items.Clear();Text="";
                if(index<0)return;
                string first=defaultModels[index];
                Items.Add(first);
                // Models without verified reasoning levels stay on Auto.
                // https://platform.claude.com/docs/en/models/overview
                if(providerIds[index]=="anthropic")
                    Items.AddRange(new string[]{"claude-sonnet-5-6","claude-opus-5-6","claude-fable-5-2"});
                foreach(string id in efforts[providerIds[index]].Keys)
                    if(!Items.Contains(id))Items.Add(id);
                string value=String.IsNullOrWhiteSpace(saved)?first:saved;
                if(!Items.Contains(value))Items.Add(value);
                SelectedIndex=Items.IndexOf(value);
            }finally{EndUpdate();}
        }
    }
    readonly bool testing;
    readonly float d;
    readonly bool compact;
    NightSky sky;
    ComboBox appearance;
    readonly ToolTip hints=new ToolTip{InitialDelay=350,AutoPopDelay=20000,ReshowDelay=200,ShowAlways=true};
    readonly Stopwatch codeAge=new Stopwatch();
    readonly System.Windows.Forms.Timer ticker=new System.Windows.Forms.Timer{Interval=1000};
    readonly System.Windows.Forms.Timer feedback=new System.Windows.Forms.Timer{Interval=1800};
    Button copied;
    string approvalId;
    bool checkedCancel,checkedDecline;
    Label packageName;
    Panel footer;
    static readonly string[] providerIds={"openai","anthropic","opencode-go"};
    static readonly string[] providerLabels={"OpenAI API","Claude API","OpenCode Go"};
    static readonly string[] defaultModels={"gpt-5.4-mini","claude-haiku-5-5","kimi-k3"};
    static readonly string[] keyLinks={"OpenAI keys  ↗","Claude keys  ↗","Go console  ↗"};
    static readonly string[] keyPages={"https://platform.openai.com/api-keys","https://platform.claude.com/settings/keys","https://opencode.ai/console"};
    Label billing,keyLabel;
    ComboBox provider;
    ModelBox model;
    TextBox secret,art;
    NumericUpDown calls;
    CheckBox remote,remember;
    Button begin,demo,revoke,pair,copy,copyHost,folder,showClient,forget,restore,openKey;
    Button reasoning;
    string level="default";
    bool deviceChoice;
    Label status,code,count,sign,package,caption;
    string client="",pin="",localAddress="",hostAddress="";
    Label clientHeading;
    Panel options,session,track,fill;
    Label sessionHeading,sessionModel,sessionState,sessionHelp,sessionUsage,sessionLimit,sessionHint;
    Label sessionPictures,sessionNetwork,sessionEdit;
    Button console;
    int attempts=-1,allowance;
    string modelState="idle";
    static readonly Dictionary<string,string[]> stateText=new Dictionary<string,string[]>{
        {"idle",new[]{"Waiting for the first request","Kite checks access when someone sends a prompt."}},
        {"contacting",new[]{"Contacting the provider…","Waiting for a response to the current request."}},
        {"accepted",new[]{"Last request accepted","Check provider usage in your account console."}},
        {"rejected",new[]{"Key or model access denied","Check the key and model access in the provider console."}},
        {"throttled",new[]{"Provider rate limit reached","Wait before retrying or check the provider’s limits."}},
        {"unavailable",new[]{"Attempt count unavailable","Kite could not read the daily count. Check host storage."}},
        {"exhausted",new[]{"Kite’s daily limit reached","Wait until midnight UTC or stop the host to edit the limit."}},
        {"failed",new[]{"Last request failed","Retry the request. If it fails again, check the provider."}},
        {"canceled",new[]{"Last request canceled","Send another prompt to try again."}}
    };
    Form approvalDialog;
    Process child;
    Family job;
    Settings current;
    bool ready,stopping,starting,failed,requestClose,enterKey;
    bool canRestore,commitPending,saveOnReady,reconnecting;
    const string ScopeNote="Each provider and model has its own projects and paired devices. Switch back to reopen them.";
    const string CountNote="Kite counts coding attempts across providers on this host, including failures. A prompt can take several attempts. The count resets at midnight UTC and does not show provider credit.";
    static readonly Color warning=Color.FromArgb(255,164,153);
    readonly List<string> mask = new List<string>();
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    int Px(int v){return (int)Math.Round(d*v);}
    Font Face(int n,bool bold=false,bool mono=false){return new Font(mono?"Consolas":bold&&n<18?"Segoe UI Semibold":"Segoe UI",n*d,bold&&(mono||n>=18)?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel);}
    T Put<T>(Control parent,T v,int x,int y,int w,int h) where T:Control {
        // Round both edges so adjacent controls share a pixel boundary even
        // when the available desktop space forces a fractional scale.
        v.SetBounds(Px(x),Px(y),Math.Max(w>0?1:0,Px(x+w)-Px(x)),Math.Max(h>0?1:0,Px(y+h)-Px(y)));
        parent.Controls.Add(v);
        return v;
    }

    Label Txt(Control p,string s,int x,int y,int w,int h,int size,Color c,bool semibold=false) {
        return Put(p,new TypeLabel{Text=s,Font=Face(size,semibold),UseMnemonic=false,ForeColor=c,Unit=d,TextAlign=ContentAlignment.MiddleLeft,AutoEllipsis=true,BackColor=Color.Transparent},x,y,w,h);
    }
    Surface Tile(Control p,int x,int y,int w,int h,Color fill,int r,Color outline){
        return Put(p,new Surface{Unit=d,BackColor=fill,Outside=p.BackColor,Radius=r,Border=outline},x,y,w,h);
    }
    Surface Field(Control p,int x,int y,int w){
        var wrap=Tile(p,x,y,w,37,input,8,line);
        wrap.Enter+=delegate{wrap.Border=orange;wrap.Invalidate();};
        wrap.Leave+=delegate{wrap.Border=line;wrap.Invalidate();};
        return wrap;
    }
    TextBox Entry(Control p,int x,int y,int w,bool pw=false,string symbol="key"){
        var wrap=Field(p,x,y,w);
        int indent=pw?40:11;
        if(pw)wrap.Paint+=(o,e)=>Glyph(e.Graphics,symbol,12*d,10*d,.95f*d,dim);
        // Keep one extra character so a paste beyond the bridge limit fails
        // validation rather than silently submitting a truncated ID or key.
        var box=Put(wrap,new TextBox{Font=Face(14),ForeColor=ink,BackColor=input,BorderStyle=BorderStyle.None,MaxLength=pw?1025:129,UseSystemPasswordChar=pw},indent,7,w-indent-10,21);
        box.Top=(wrap.Height-box.Height)/2;
        wrap.Click+=delegate{box.Focus();};
        return box;
    }
    Button Action(Control p,string s,int x,int y,int w,int h,EventHandler click,bool primary=false){
        var b=Put(p,new KeyButton{Unit=d,Primary=primary,Text=s,Font=Face(14,true),BackColor=p.BackColor,
            ForeColor=ink,Cursor=Cursors.Hand,UseVisualStyleBackColor=false},x,y,w,h);
        b.Click+=click;return b;
    }
    Button Link(Control p,string s,int x,int y,int w,EventHandler click){
        var b=(KeyButton)Action(p,s,x,y,w,25,click);b.Bare=true;b.ForeColor=orange;b.Font=Face(13,true);return b;
    }
    Panel Card(int x,int y,int w,int h){
        return Tile(this,x,y,w,h,panel,16,edge);
    }
    void Hr(Control p,int x,int y,int w){
        Put(p,new Panel{BackColor=edge},x,y,w,1);
    }

    void Mark(Control p,string symbol,int x,int y,Color c){
        int original=scene;
        var symbolBox=Put(p,new Panel{BackColor=p.BackColor},x,y,28,34);
        symbolBox.Paint+=(o,e)=>Glyph(e.Graphics,symbol,2*d,6*d,1.22f*d,Recolor(c,original));
    }
    void SetStatus(string s,bool error=false){
        status.Text=Clean(s); status.ForeColor=error?warning:muted;
        status.AccessibleRole=AccessibleRole.StatusBar;
        status.AccessibleName="Host activity. "+status.Text;
        hints.SetToolTip(status,status.Text);
    }
    string Clean(string s){
        if(String.IsNullOrWhiteSpace(s))return "";
        foreach(string k in mask)if(!String.IsNullOrEmpty(k))s=s.Replace(k,"[hidden]");
        return s.Length>420?s.Substring(0,420):s;
    }
    void OpenConsole(int index){
        if(index<0||index>=keyPages.Length)return;
        try{Process.Start(new ProcessStartInfo(keyPages[index]){UseShellExecute=true});}
        catch{SetStatus("Could not open the provider’s API key page.",true);}
    }
    static void Explain(ToolTip hint,Control label,string text){
        label.Text=text;
        label.AccessibleName=text;
        hint.SetToolTip(label,text);
    }
    void ShowSession(bool live){
        if(current==null)return;
        int index=Array.IndexOf(providerIds,current.provider);
        console.Visible=live&&index>=0;
        if(live&&index>=0){
            console.Text=keyLinks[index];
            hints.SetToolTip(console,keyPages[index]);
        }
        sessionHeading.Text=live&&index>=0?providerLabels[index]:"Demo session";
        Explain(hints,sessionModel,live?Clean(current.model)+"  ·  "+ReasonName(current.effort)+(current.allowEffort?"  ·  Device choice":""):"Sample workspace");
        sessionState.ForeColor=!live?ink:modelState=="accepted"?green:
            modelState=="idle"||modelState=="canceled"?ink:modelState=="contacting"?orange:warning;
        var state=stateText[modelState];
        sessionState.Text=live?state[0]:"Try Kite without an API key";
        sessionState.AccessibleName=live?"Model access. "+sessionState.Text:sessionState.Text;
        sessionHelp.Text=!live?"Sample replies run here without contacting a provider.":
            index==2&&modelState=="accepted"?"Open the Go console to check your plan usage.":state[1];

        bool known=attempts>=0&&modelState!="unavailable";
        string total=known?attempts+" / "+allowance:"Unavailable";
        sessionUsage.Text=live?"Kite coding attempts today":"Connect a device";
        sessionLimit.Visible=live;
        sessionLimit.Text=live?total:"";
        sessionLimit.AccessibleName=known?attempts+" attempts used today. Limit "+allowance:"Daily attempt count unavailable";
        sessionLimit.ForeColor=known&&attempts>=allowance?warning:ink;
        track.Visible=live&&known;
        int pixels=known&&allowance>0?(int)Math.Round(Math.Min(1.0,attempts/(double)allowance)*track.Width):0;
        fill.Width=pixels;
        fill.BackColor=attempts>=allowance?warning:orange;
        sessionHint.Top=sessionUsage.Top+Px(live&&known?(compact?45:55):(compact?28:38));
        sessionHint.Text=live?"All coding providers · Resets at 00:00 UTC\nFailed attempts count. One prompt may take several calls.":
            current.remote?"Browser users need the host address and a fresh code.\nThe matching Windows app only needs the code.":
            "Open the local address in a browser on this PC.\nPaste the pairing code to connect.";
        foreach(var c in new Control[]{sessionUsage,sessionLimit,track,fill,sessionHint})hints.SetToolTip(c,live?CountNote:"");
        sessionPictures.Text=live?String.IsNullOrEmpty(current.artKey)?"OpenAI pictures off":"OpenAI pictures on · Separate billing · 3 attempts per day":
            "Demo projects stay separate from live projects";
        sessionNetwork.Text=current.remote?"Remote access via OpenTunnel":"Local access only on this PC";
        sessionEdit.Text=live?"Stop the host to edit settings. Each provider and model has its own projects and paired devices.":
            "Choose "+(canRestore?"Load saved key":"Enter key")+" to end the demo. Start live, then pair again with a fresh code.";
    }
    void RefreshButtons(){
        bool on=child!=null,ok=on&&ready&&!stopping;
        bool live=on&&current!=null&&!String.IsNullOrEmpty(current.key);
        options.Enabled=options.Visible=!on;
        session.Visible=on;
        if(on)ShowSession(live);
        begin.Text=on?(stopping?"Stopping…":"Stop host"):"Start live";
        begin.Enabled=!stopping;
        demo.Text=on&&!live?(canRestore?"Load saved key":"Enter key"):"Test for free";
        demo.Enabled=!on||(!live&&!stopping);
        demo.Visible=!live;
        copy.Enabled=ok&&!reconnecting&&pin.Length>0;
        copyHost.Visible=ok&&hostAddress.Length>0;
        copyHost.Enabled=ok&&hostAddress.Length>0&&!reconnecting&&!failed;
        if(!copyHost.Enabled&&copied==copyHost)ResetFeedback();
        caption.Width=copyHost.Visible?copyHost.Left-caption.Left-Px(6):code.Parent.Width;
        pair.Enabled=ok&&!reconnecting;revoke.Enabled=ok;
        ShowPackage();
        forget.Enabled=!on&&profile.Exists;
        restore.Visible=forget.Visible=forget.Enabled;

        sign.Text=!on?"Offline":stopping?"Stopping":failed?"Error":reconnecting?"Retrying":!ok?"Starting":!live?"Demo":current.remote?"Online":"Local";
        ((TypeLabel)sign).PlateColor=!on?Color.FromArgb(241,paper):ok&&live&&!reconnecting?Color.FromArgb(243,19,52,50):Color.FromArgb(245,tint);
        count.ForeColor=count.Text=="0 paired"?muted:green;count.Invalidate();
        sign.ForeColor=!on?muted:ok&&live&&!reconnecting?green:orange;
        sign.AccessibleName="Host connection. "+sign.Text;
        sign.Invalidate();
        ((KeyButton)begin).Symbol=on?"stop":"play";
        ((KeyButton)begin).Primary=!on;
        ((KeyButton)demo).Primary=on&&!live;
        ((KeyButton)copy).Primary=copy.Enabled;
        begin.Invalidate();demo.Invalidate();copy.Invalidate();
    }
    // Use a short, wider layout before shrinking any type on laptop displays.
    // The working area excludes taskbars. Leave room for the scaled title bar.
    public HostWindow(string[] args,bool test,float scale=0,int screenWidth=0,int screenHeight=0,Profile storage=null) {
        testing=test;
        profile=storage??new Profile(false,test);
        scene=testing?0:ReadScene(profile.AppearancePath);
        Text="Kite Host";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=paper;
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;
        AutoScaleMode=AutoScaleMode.None;
        StartPosition=FormStartPosition.CenterScreen;
        AutoScroll=true;DoubleBuffered=true;
        var area=Screen.PrimaryScreen.WorkingArea;
        float desired=GetDpiForWindow(Handle)/96f;
        if(testing&&scale>0){
            desired=scale;
            area=screenWidth>0?new Rectangle(0,0,screenWidth,screenHeight):new Rectangle(0,0,1800,1200);
        }
        var width=area.Width-(int)Math.Ceiling(24*desired);
        var height=area.Height-(int)Math.Ceiling(49*desired);
        compact=height<Math.Min(1.34f,desired)*736 && width>=1000 || height<741;
        int W=compact?1104:1048,H=compact?568:800;
        int margin=compact?20:24,header=compact?124:202,section=compact?380:516,bar=H-header-section;
        int gap=16,col=(W-2*margin-gap)/2,rx=W-margin-col,pad=compact?20:24;
        int inner=col-2*pad,half=(inner-12)/2,split=pad+half+12;
        int body=header+section;
        d=Math.Max(.90f,Math.Min(desired,Math.Min(width/(float)W,height/(float)H)));
        DarkTitle(this);
        ClientSize=new Size(Math.Min(Px(W),area.Width-24),Math.Min(Px(H),area.Height-(int)Math.Ceiling(43*desired)));
        AutoScrollMinSize=new Size(Px(W),Px(H));
        Font=Face(14);ForeColor=ink;

        sky=Put(this,new NightSky(),0,0,W,header);
        int baseY=compact?13:46;
        var logo=Put(sky,new Panel{BackColor=Color.Transparent},margin,baseY,54,54);
        logo.Paint+=(o,e)=>Kite(e.Graphics,0,0,53*d);
        Txt(sky,"Kite Host",margin+68,baseY-2,254,55,38,ink,true);
        Txt(sky,"Projects stay on this PC.\nYou approve each shell command.",margin+6,baseY+53,compact?370:329,49,16,ink);
        sign=Txt(sky,"",W-margin-122,compact?15:26,122,34,14,muted,true);
        sign.TextAlign=ContentAlignment.MiddleCenter;((TypeLabel)sign).Plate=((TypeLabel)sign).Dot=true;
        var theme=Field(sky,W-margin-122,compact?63:140,122);
        theme.Outside=theme.BackColor=Color.Transparent;
        var picker=Put(theme,new Panel{BackColor=input},10,8,102,21);
        appearance=Put(picker,new SelectBox{Font=Face(14),Unit=d,ItemHeight=Px(28),
            AccessibleName="Theme",AccessibleDescription="Choose the host artwork and colors."},-2,0,104,29);
        appearance.Top=(picker.Height-appearance.Height)/2;
        appearance.Items.AddRange(scenes);
        appearance.SelectedIndex=scene;
        appearance.SelectedIndexChanged+=delegate{SetScene(appearance.SelectedIndex);};
        theme.Click+=delegate{appearance.Focus();appearance.DroppedDown=true;};
        hints.SetToolTip(appearance,"Change the host theme");

        options=Card(margin,header,col,section);
        int topPad=compact?10:16;
        Mark(options,"tune",pad,topPad,lilac);
        Txt(options,"Host settings",pad+38,topPad,166,34,20,ink,true);
        restore=Link(options,"Restore",col-pad-217,topPad+5,80,delegate{RestoreSaved();});
        hints.SetToolTip(restore,"Replace the current fields with this host’s saved settings.");
        forget=Link(options,"Forget saved keys",col-pad-129,topPad+5,137,delegate{
            try{
                profile.Store(null);canRestore=false;
                secret.Clear();art.Clear();secret.ClearUndo();art.ClearUndo();remember.Checked=false;RefreshButtons();
                SetStatus("Saved credentials removed from this Windows account.");
            }catch{SetStatus("Could not clear saved credentials.",true);}
        });
        forget.ForeColor=muted;
        Hr(options,pad,compact?53:63,inner);
        int y=compact?59:75;
        Txt(options,"Provider",pad,y,half,22,14,muted,true);
        Txt(options,"Model",split,y,64,22,14,muted,true);
        reasoning=Link(options,"Reasoning",split+64,y-1,half-64,delegate{
            while(true){
                var original=model.Text;
                using(var dialog=ReasoningDialog())dialog.ShowDialog(this);
                if(original==model.Text)break;
            }
        });
        y+=compact?24:27;
        var providerField=Field(options,pad,y,half);
        var dropdown=Put(providerField,new Panel{BackColor=input},10,8,half-20,21);
        provider=Put(dropdown,new SelectBox{Font=Face(14),Unit=d,ItemHeight=Px(23),AccessibleName="Provider"},-2,0,half-18,29);
        provider.Top=(dropdown.Height-provider.Height)/2;
        providerField.Click+=delegate{provider.Focus();provider.DroppedDown=true;};
        provider.Items.AddRange(providerLabels);
        var modelField=Field(options,split,y,half);
        var modelClip=Put(modelField,new Panel{BackColor=input},10,8,half-20,21);
        model=Put(modelClip,new ModelBox{Font=Face(14),Unit=d,ItemHeight=Px(25),DropDownWidth=Px(294)},-2,0,half-18,29);
        model.Top=(modelClip.Height-model.Height)/2;
        modelField.Click+=delegate{model.Focus();model.DroppedDown=true;};
        hints.SetToolTip(model,"Choose a model or type a custom ID. Access depends on your provider account.");
        hints.SetToolTip(provider,ScopeNote);
        y=compact?124:148;
        keyLabel=Txt(options,"Coding API key",pad,y,(compact?half:inner)-110,23,14,muted,true);
        openKey=Link(options,"Get API key  ↗",pad+(compact?half:inner)-109,y-1,115,delegate{OpenConsole(provider.SelectedIndex);});
        secret=Entry(options,pad,y+(compact?25:27),compact?half:inner,true);secret.AccessibleName="Coding API key";
        int artX=compact?split:pad;
        y=compact?124:222;
        Txt(options,"OpenAI picture key",artX,y,145,23,14,muted,true);
        Txt(options,"·  Optional",artX+147,y,84,23,13,dim);
        art=Entry(options,artX,y+(compact?25:27),compact?half:inner,true,"picture");
        art.AccessibleName="Optional OpenAI picture key";

        y=compact?196:299;
        var dailyLabel=Txt(options,"Daily coding limit",pad,y+5,141,25,14,ink,true);
        var limitHelp=Txt(options,"attempts · UTC",pad+147,y+5,144,25,13,muted);
        hints.SetToolTip(dailyLabel,CountNote);hints.SetToolTip(limitHelp,CountNote);
        var numeric=Field(options,col-pad-116,y,116);
        var numberField=Put(numeric,new Panel{BackColor=input},34,3,48,31);
        calls=Put(numberField,new NumericUpDown{Font=Face(14,true,true),Minimum=1,Maximum=500,Value=30,BorderStyle=BorderStyle.None,TextAlign=HorizontalAlignment.Center,BackColor=input,ForeColor=ink,AccessibleName="Kite daily coding attempt limit",AccessibleDescription=CountNote},0,0,66,21);
        hints.SetToolTip(calls,CountNote);
        calls.Top=(numberField.Height-calls.Height)/2;
        var minus=Link(numeric,"−",3,4,27,delegate{calls.DownButton();});minus.ForeColor=muted;minus.Font=Face(18);minus.AccessibleName="Decrease daily call limit";
        var plus=Link(numeric,"+",85,4,28,delegate{calls.UpButton();});plus.ForeColor=muted;plus.Font=Face(18);plus.BringToFront();plus.AccessibleName="Increase daily call limit";
        minus.Height=plus.Height=Px(29);
        calls.Width=numberField.Width+calls.Controls[0].Width;
        billing=Txt(options,"",pad,y+37,inner,40,13,muted);
        y=compact?276:389;
        Hr(options,pad,y,inner);
        remember=Put(options,new Switch{Unit=d,Text="Save keys encrypted for this Windows user",Checked=true,Font=Face(14)},pad,y+(compact?4:12),inner,25);
        y+=compact?32:44;
        remote=Put(options,new Switch{Unit=d,Text="Enable remote access with OpenTunnel",Font=Face(14,true)},pad,y,inner,25);
        if(profile.LocalOnly){remote.Text="Remote access unavailable";remote.Enabled=false;}
        Txt(options,profile.LocalOnly?
            "This build runs on this PC. Remote pairing requires\na host with a configured internet address.":
            "Kite gets a public address and requires pairing.\nThe relay can see connection metadata.",pad+44,y+25,inner-44,39,13,muted);

        // A running host shows a readable, keyboard-accessible session summary
        // instead of a disabled copy of the credentials and editable controls.
        session=Card(margin,header,col,section);
        session.Visible=false;
        Mark(session,"terminal",pad,topPad,lilac);
        sessionHeading=Txt(session,"",pad+38,topPad,inner-180,34,20,ink,true);
        console=Link(session,"",col-pad-134,topPad+5,140,delegate{
            if(current!=null)OpenConsole(Array.IndexOf(providerIds,current.provider));
        });
        Hr(session,pad,compact?53:63,inner);
        y=compact?59:77;
        sessionModel=Txt(session,"",pad,y,inner,25,15,muted,true);
        sessionState=Txt(session,"",pad,y+(compact?27:33),inner,29,18,ink,true);
        sessionState.AccessibleRole=AccessibleRole.StatusBar;
        sessionHelp=Txt(session,"",pad,y+(compact?57:65),inner,compact?26:44,14,muted);
        y=compact?151:202;
        Hr(session,pad,y,inner);
        y+=compact?10:18;
        sessionUsage=Txt(session,"",pad,y,inner-155,29,16,ink,true);
        sessionLimit=Txt(session,"",col-pad-150,y,150,29,16,ink,true);
        sessionLimit.TextAlign=ContentAlignment.MiddleRight;
        track=Put(session,new Panel{BackColor=edge},pad,y+(compact?36:41),inner,5);
        fill=Put(track,new Panel{BackColor=orange},0,0,0,5);
        sessionHint=Txt(session,"",pad,y+(compact?45:55),inner,42,14,muted);
        y=compact?255:351;
        Hr(session,pad,y,inner);
        sessionPictures=Txt(session,"",pad,y+(compact?11:20),inner,25,14,ink,true);
        sessionNetwork=Txt(session,"",pad,y+(compact?40:54),inner,25,14,ink,true);
        sessionEdit=Txt(session,"",pad,y+(compact?69:89),inner,45,14,muted);

        int pairingHeight=compact?242:300;
        var top=Card(rx,header,col,pairingHeight);
        Mark(top,"link",pad,topPad,orange);
        Txt(top,"Pair a device",pad+38,topPad,222,34,20,ink,true);
        count=Txt(top,"0 paired",col-pad-104,topPad+2,104,30,14,muted);count.TextAlign=ContentAlignment.MiddleRight;
        caption=Txt(top,"",pad,compact?46:56,inner,25,14,muted);
        copyHost=Link(top,"Copy host address",col-pad-151,compact?46:56,157,delegate{Copy(hostAddress,copyHost);});
        ((KeyButton)copyHost).Symbol="copy";
        copyHost.AccessibleDescription="Share the HTTPS address privately. Browser users enter it and the one-time code in Connect.";
        hints.SetToolTip(copyHost,copyHost.AccessibleDescription);
        var pinBox=Tile(top,pad,compact?77:93,inner,compact?63:80,input,12,line);
        pinBox.Border=edge;
        code=Put(pinBox,new CodeLabel{Unit=d,Font=Face(compact?28:30,true,true),BackColor=Color.Transparent,
            UseMnemonic=false,TextAlign=ContentAlignment.MiddleCenter,AccessibleName="One-time pairing code"},
            19,compact?9:12,inner-38,compact?45:56);
        y=compact?151:187;
        copy=Action(top,"Copy code",pad,y,half,39,delegate{Copy(pin,copy);});
        ((KeyButton)copy).Symbol="copy";
        pair=Action(top,"New code",split,y,half,39,delegate{Send("pair");});
        ((KeyButton)pair).Symbol="new";
        Hr(top,pad,compact?201:242,inner);
        y=compact?208:257;
        revoke=Link(top,"Disconnect all",col-pad-133,y,139,delegate{Send("revoke");});revoke.ForeColor=ink;
        ((KeyButton)revoke).Symbol="plug";
        Txt(top,"Disconnecting also cancels active codes.",pad,y,inner-145,25,13,muted);

        int bottomY=pairingHeight+(compact?12:16);
        var bottom=Card(rx,header+bottomY,col,section-bottomY);
        Mark(bottom,"monitor",pad,compact?13:17,green);
        clientHeading=Txt(bottom,"Windows client",pad+38,compact?12:16,compact?168:358,35,19,ink,true);
        packageName=Txt(bottom,"",pad,compact?57:60,inner,26,15,ink,true);
        package=Txt(bottom,"",pad,compact?83:87,inner,27,13,muted);
        int bw=compact?128:half;
        y=compact?13:135;
        folder=Action(bottom,"Show in folder",compact?col-pad-bw*2-10:pad,y,compact?bw+12:bw,compact?35:39,delegate{
            try{if(!File.Exists(client))throw new IOException();
                Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe"),"/select,\""+client+"\""){UseShellExecute=true});
            }catch{
                if(!File.Exists(client)){SetClient("");RefreshButtons();}
                SetStatus("Could not locate the client package in Explorer.",true);
            }
        });
        ((KeyButton)folder).Symbol="folder";
        showClient=Action(bottom,"Copy path",compact?col-pad-bw+12:split,y,compact?bw-12:bw,compact?35:39,delegate{
            Copy(localAddress.Length>0?localAddress:client,showClient);
        });
        ((KeyButton)showClient).Symbol="copy";
        if(compact){folder.Font=Face(13,true);showClient.Font=Face(13,true);}
        remote.CheckedChanged+=delegate{if(child==null)ShowPackage();};
        SetClient("");

        footer=Put(this,new Panel{BackColor=paper},0,body,W,bar);
        status=Txt(footer,"",margin+2,3,W-2*margin-345,bar-6,14,muted);
        status.AccessibleName="Host activity";
        demo=Action(footer,"Test for free",W-margin-319,(bar-41)/2,154,41,delegate{
            if(child==null)Launch(true);else{enterKey=true;Stop(false);}
        });
        begin=Action(footer,"Start host",W-margin-153,(bar-41)/2,153,41,delegate{if(child==null)Launch(false);else Stop(false);},true);
        hints.SetToolTip(begin,ScopeNote);
        provider.SelectedIndexChanged+=delegate{
            int index=provider.SelectedIndex;
            ResetEffort();
            secret.Clear();secret.ClearUndo();
            openKey.Enabled=index>=0;
            model.Populate(index);
            if(index<0)return;
            openKey.Text=keyLinks[index];hints.SetToolTip(openKey,keyPages[index]);
            keyLabel.Text=index==2?"Go API key":index==1?"Claude API key":"OpenAI API key";
            secret.AccessibleName=providerLabels[index]+" coding API key";
            billing.Text=index==2?
                "Use a covered user’s Go key. “Use balance” may cost extra.\nOpenAI bills pictures separately, up to 3 attempts per day.":
                "A prompt may use multiple calls.\nPictures are billed separately, up to 3 attempts per day.";
            hints.SetToolTip(billing,billing.Text);
            if(!starting&&child==null)SetStatus(ScopeNote);
        };
        // Arrow keys preview other IDs while the menu is open. Keep the
        // reasoning settings until a different model is actually chosen.
        string beforeMenu=null;
        model.DropDown+=delegate{beforeMenu=model.Text;};
        model.KeyDown+=(o,e)=>{
            if(e.KeyCode!=Keys.Escape||beforeMenu==null)return;
            e.SuppressKeyPress=true;
            model.Text=beforeMenu;
            model.DroppedDown=false;
            model.SelectAll();
        };
        model.DropDownClosed+=delegate{
            if(beforeMenu!=null&&model.Text!=beforeMenu)ModelChanged();
            beforeMenu=null;
        };
        model.TextChanged+=delegate{if(beforeMenu==null)ModelChanged();};
        model.AccessibleDescription=provider.AccessibleDescription=ScopeNote;
        provider.SelectedIndex=0;
        FormClosing+=delegate(object s,FormClosingEventArgs e) {
            if(e.CloseReason==CloseReason.UserClosing&&child!=null){e.Cancel=true;Stop(true);}
        };
        SetStatus("Start live uses your provider account. Test for free runs a demo with no API calls.");
        bool autostart=false;
        bool demoStartup=Array.IndexOf(args,"--demo")>=0;
        bool wantRemote=!profile.LocalOnly&&Array.IndexOf(args,"--remote")>=0;
        remote.Checked=wantRemote;
        canRestore=demoStartup&&profile.Exists;
        if(!demoStartup&&profile.Exists&&RestoreSaved())
            autostart=Array.IndexOf(args,"--start")>=0&&secret.Text.Length>0;
        try{if(!testing)Settings.Unseal(Settings.Seal(new Settings()));}
        catch(CryptographicException){
            remember.Enabled=remember.Checked=false;
            remember.Text="Keys stay in memory. Windows encryption is unavailable.";
            remember.Font=Face(13);
        }
        ticker.Tick+=delegate{UpdateCaption();};
        feedback.Tick+=delegate{ResetFeedback();};
        SetPin("");RefreshButtons();
        ActiveControl=provider;
        Shown+=delegate{
            var pos=Screen.FromControl(this).WorkingArea;
            Location=new Point(pos.Left+(pos.Width-Width)/2,pos.Top+(pos.Height-Height)/2);
            if(autostart)Launch(false);
            else if(demoStartup)Launch(true);
        };
    }

    bool RestoreSaved(){
        try{
            ApplySaved(profile.Load());
            canRestore=false;
            SetStatus("Saved "+providerLabels[provider.SelectedIndex]+" settings loaded. Review the model and choose Start live.");
            return true;
        }catch{
            SetStatus("Could not load saved settings. Re-enter your keys to start.",true);
            return false;
        }
    }
    void ApplySaved(Settings saved){
        // An unrecognized or corrupted provider must never inherit another
        // provider's credential or silently route it to a default endpoint.
        int index=Array.IndexOf(providerIds,(saved.provider??"").Trim().ToLowerInvariant());
        if(index<0||saved.daily<calls.Minimum||saved.daily>calls.Maximum)throw new InvalidDataException();
        starting=true;
        try{
            provider.SelectedIndex=index;
            model.Populate(index,saved.model);
            SetEffort(saved.effort,saved.allowEffort);
            secret.Text=saved.key??"";art.Text=saved.artKey??"";secret.ClearUndo();art.ClearUndo();
            calls.Value=saved.daily;remote.Checked=!profile.LocalOnly&&saved.remote;
        }finally{starting=false;}
    }
    static Dictionary<string,Dictionary<string,string[]>> ReadCatalog(){
        using(var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("Kite.efforts.json")))
            return new JavaScriptSerializer().Deserialize<Dictionary<string,Dictionary<string,string[]>>>(reader.ReadToEnd());
    }
    static readonly Dictionary<string,Dictionary<string,string[]>> efforts=ReadCatalog();
    static string ReasonName(string value){
        switch(value){
            case "none":return "Off";
            case "minimal":return "Minimal";
            case "low":return "Low";
            case "medium":return "Medium";
            case "high":return "High";
            case "xhigh":return "Extra high";
            case "max":return "Maximum";
            default:return "Auto";
        }
    }
    static string ReasonHelp(string value,bool budget){
        switch(value){
            case "none":return "Skip extra thinking for simple changes like renaming a button.";
            case "minimal":return "Use very little time for quick edits like changing text.";
            case "low":return "Quick changes like making the player jump higher.";
            case "medium":return "Everyday builds like adding a new level or a score.";
            case "high":return "Think longer about tricky bugs or rules that work together.";
            case "xhigh":return "Spend more time planning a big change across many files.";
            case "max":return "Use the most thinking time for especially difficult problems.";
            default:return budget?"Leave extra thinking off unless you choose a level.":"Use the model’s usual setting. A good place to start.";
        }
    }
    string[] Levels(){
        string[] choices;
        return provider.SelectedIndex>=0 && efforts[providerIds[provider.SelectedIndex]].TryGetValue(model.Text.Trim(),out choices)
            ?choices:new string[0];
    }
    void ModelChanged(){
        ResetEffort();
        if(!starting&&child==null&&model.ContainsFocus)SetStatus(ScopeNote);
    }
    void ResetEffort(){SetEffort("default",false);}
    void SetEffort(string value,bool personal){
        var choices=Levels();
        bool valid=value=="default" || Array.IndexOf(choices,value)>=0;
        level=valid?value:"default";
        deviceChoice=valid&&personal&&choices.Length>0;
        reasoning.Text="Reasoning · "+ReasonName(level);
        hints.SetToolTip(reasoning,deviceChoice?"Paired users can choose a level per message.":"Choose how much time the model spends thinking.");
    }
    Form ReasoningDialog(){
        var levels=Levels();
        bool fixedMode=levels.Length==0,go=fixedMode && provider.SelectedIndex==2 && model.Text.Trim()=="kimi-k3";
        int h=fixedMode?(go?285:224):233+39*(1+levels.Length);
        var picker=new Form{Text="Kite Host",BackColor=panel,ForeColor=ink,AutoScaleMode=AutoScaleMode.None,
            ClientSize=new Size(Px(596),Px(h)),FormBorderStyle=FormBorderStyle.FixedDialog,
            StartPosition=FormStartPosition.CenterParent,MinimizeBox=false,MaximizeBox=false,ShowInTaskbar=false};
        DarkTitle(picker);
        Txt(picker,"Reasoning",24,15,520,36,24,ink,true);
        var name=Txt(picker,"",24,52,548,24,14,orange,true);
        var selectedModel=model.Text.Trim();
        name.Text=selectedModel.Length>48?selectedModel.Substring(0,46)+"…":selectedModel;
        if(fixedMode){
            Txt(picker,go?"Kimi K3 handles its own thinking. For a choice of Low, High or Maximum on Go, try Kimi K3.2 Flash.":
                "Kite uses the model’s usual thinking setting here. It has no verified level controls for this model.",24,84,548,60,16,ink);
            if(go){
                Txt(picker,"Switching models opens a separate project list. Pair devices again after switching. Return to Kimi K3 to see your current projects.",24,148,548,54,14,muted);
                picker.AcceptButton=Action(picker,"Use Kimi K3.2 Flash",386,h-58,186,38,delegate{
                    model.Text="kimi-k3.2-flash";picker.DialogResult=DialogResult.OK;
                },true);
            }
            picker.CancelButton=Action(picker,go?"Keep Kimi K3":"Close",go?218:414,h-58,158,38,delegate{picker.Close();},!go);
            return picker;
        }
        Txt(picker,"More thinking can take longer and use more credits. Applies to coding only.",24,79,552,26,14,muted);
        string selected=level;
        int y=114;
        var choices=new List<string>{"default"};choices.AddRange(levels);
        foreach(string item in choices){
            string value=item;
            string help=ReasonHelp(value,provider.SelectedIndex==1);
            var pick=Put(picker,new RadioButton{Text=ReasonName(value),Font=Face(15,true),ForeColor=ink,
                Cursor=Cursors.Hand,AccessibleDescription=help,Checked=selected==value},24,y,118,36);
            var info=Txt(picker,help,144,y,432,36,14,muted);
            info.Cursor=Cursors.Hand;
            info.Click+=delegate{pick.Checked=true;pick.Focus();};
            pick.CheckedChanged+=delegate{if(pick.Checked)selected=value;};
            y+=39;
        }
        Hr(picker,24,y+2,548);
        var allow=Put(picker,new Switch{Unit=d,Text="Let paired users choose for each message",Checked=deviceChoice,Font=Face(14)},24,y+12,548,31);
        picker.CancelButton=Action(picker,"Cancel",316,h-58,118,38,delegate{picker.Close();});
        picker.AcceptButton=Action(picker,"Apply",444,h-58,128,38,delegate{SetEffort(selected,allow.Checked);picker.DialogResult=DialogResult.OK;},true);
        return picker;
    }
    Settings ReadInputs(bool simulate){
        return new Settings{provider=providerIds[provider.SelectedIndex],model=model.Text.Trim(),
            effort=simulate?"default":level,allowEffort=!simulate&&deviceChoice,
            key=simulate?"":secret.Text.Trim(),artKey=simulate?"":art.Text.Trim(),daily=(int)calls.Value,remote=!profile.LocalOnly&&remote.Checked};
    }
    void ResetFeedback(){
        feedback.Stop();
        if(copied!=null)copied.Text=copied==copy?"Copy code":copied==copyHost?"Copy host address":localAddress.Length>0?"Copy address":"Copy path";
        copied=null;
    }
    void Copied(Button button){
        ResetFeedback();
        copied=button;button.Text="Copied";
        feedback.Start();
    }
    string testClipboard;
    void Copy(string text,Button button){
        if(text.Length==0)return;
        try{
            if(testing)testClipboard=text;else Clipboard.SetText(text);
            Copied(button);
        }
        catch{SetStatus("Clipboard unavailable. Try again.",true);}
    }
    static bool Matches(string s,string pattern){
        return System.Text.RegularExpressions.Regex.IsMatch(s,pattern);
    }
    bool Invalid(Control field,string message){
        field.Focus();
        if(field==model)model.SelectAll();else ((TextBox)field).SelectAll();
        SetStatus(message,true);
        field.AccessibleDescription=message;
        return false;
    }
    bool CheckInputs(Settings value){
        model.AccessibleDescription=ScopeNote;
        secret.AccessibleDescription=art.AccessibleDescription="";
        if(value.provider=="opencode-go"&&(value.model.Contains("/")||value.model.Length==0))
            return Invalid(model,"Enter a Go model ID such as kimi-k3 without the opencode-go/ prefix.");
        if(value.model.Length>128)return Invalid(model,"The model ID must be 128 characters or fewer.");
        if(!Matches(value.model,@"\A[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}\z"))
            return Invalid(model,"Check the model ID. Start with a letter or number and omit spaces.");
        const string keyPattern=@"\A[!-~]{16,1024}\z";
        if(!Matches(value.key,keyPattern))
            return Invalid(secret,"Enter a valid "+providerLabels[provider.SelectedIndex]+" key without spaces or choose Test for free.");
        if(value.artKey.Length>0&&!Matches(value.artKey,keyPattern))
            return Invalid(art,"Check the OpenAI picture key or leave that field empty.");
        return true;
    }
    void CommitReadyProfile(){
        if(!commitPending||!ready||failed||stopping||requestClose||current==null||String.IsNullOrEmpty(current.key))return;
        commitPending=false;
        try{profile.Store(saveOnReady?current:null);}
        catch{SetStatus("Host running. Windows could not update saved settings. The previous settings are unchanged.",true);}
    }
    void Launch(bool simulate){
        if(child!=null)return;
        if(provider.SelectedIndex<0){SetStatus("Choose a coding provider first.",true);provider.Focus();return;}
        var settings=ReadInputs(simulate);
        if(!simulate&&!CheckInputs(settings))return;
        // Don't replace a valid saved provider on a failed launch, an early stop
        // or a demo. Capture the switch before the settings pane is disabled.
        commitPending=!simulate&&remember.Enabled;
        saveOnReady=remember.Checked;
        mask.Clear();
        mask.Add(settings.key);mask.Add(settings.artKey);
        string root=AppDomain.CurrentDomain.BaseDirectory;
        string testArgs=String.IsNullOrEmpty(testOutput)?"--pipe-test-child":"--pipe-test-child --preview";
        var start=new ProcessStartInfo(testing?Application.ExecutablePath:Path.Combine(root,"runtime","node.exe"),testing?testArgs:"host\\home.mjs"){
            WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
        start.EnvironmentVariables.Clear();
        foreach(string key in new[]{"SystemRoot","WINDIR","PATH","PATHEXT","SYSTEMDRIVE","PROGRAMDATA","APPDATA","LOCALAPPDATA",
                "USERPROFILE","HOME","TEMP","TMP","HOMEDRIVE","HOMEPATH","USERNAME","USERDOMAIN","COMSPEC","NUMBER_OF_PROCESSORS",
                "PROCESSOR_ARCHITECTURE","ProgramFiles","ProgramFiles(x86)"}) {
            string value=Environment.GetEnvironmentVariable(key);
            if(value!=null)start.EnvironmentVariables[key]=value;
        }
        // Scope follows the distribution. Turning off the tunnel temporarily
        // must not move a configured host into the public build's workspace.
        start.EnvironmentVariables["KITE_HOST_SCOPE"]=profile.LocalOnly?"local-only":"configured";
        var p=new Process{StartInfo=start};
        current=settings;ready=failed=stopping=reconnecting=false;
        modelState="idle";attempts=-1;allowance=settings.daily;
        SetPin("");count.Text="0 paired"; SetClient("");
        SetStatus("Starting Kite Studio…");
        // Process.Exited can arrive before the final stdout line. Drain it on
        // the same UI queue so a specific startup error survives the exit.
        bool drained=false,exited=false;
        p.OutputDataReceived+=(o,e)=>Post(p,()=>{
            if(e.Data!=null)UpdateLine(e.Data);
            else{drained=true;if(exited)Finished(p);}
        });
        p.ErrorDataReceived+=(o,e)=>{}; // Never expose raw subprocess logs or provider errors.
        p.Exited+=delegate{Post(p,()=>{
            exited=true;
            if(drained){Finished(p);return;}
            // A subprocess may have inherited the pipe. Never wait indefinitely.
            var fallback=new System.Windows.Forms.Timer{Interval=650};
            fallback.Tick+=delegate{fallback.Stop();fallback.Dispose();if(child==p)Finished(p);};
            fallback.Start();
        });};
        child=p;UpdateCaption();RefreshButtons();
        try {
            if(!testing&&!File.Exists(Path.Combine(root,"host","home.mjs")))throw new FileNotFoundException();
            p.Start();
            job=new Family(p);
            p.EnableRaisingEvents=true;
            p.BeginOutputReadLine();p.BeginErrorReadLine();
            string cfg=new JavaScriptSerializer().Serialize(settings);
            WriteLine(p,cfg);
        }catch{
            failed=true;SetStatus("Kite could not start. Check the runtime and host files, then retry.",true);
            Terminate();Finished(p);
        }
    }
    void Post(Process p,Action work){
        try{
            if(!IsDisposed && IsHandleCreated)BeginInvoke((Action)delegate{if(child==p&&!IsDisposed)work();});
        }catch(InvalidOperationException){}
    }
    void SetClient(string path){
        client="";
        try {
            if(Path.IsPathRooted(path)&&!path.StartsWith("\\")&&path.IndexOf('"')<0
                && (String.Equals(Path.GetExtension(path),".zip",StringComparison.OrdinalIgnoreCase)
                    ||String.Equals(Path.GetExtension(path),".exe",StringComparison.OrdinalIgnoreCase)))
                client=Path.GetFullPath(path);
        }catch{}
        if(copied==showClient)ResetFeedback();
        ShowPackage();
    }
    void ShowPackage(){
        bool local=profile.LocalOnly||!(current==null?remote.Checked:current.remote);
        bool running=child!=null&&ready&&!stopping;
        clientHeading.Text=local?"Local preview":"Windows client";
        folder.Visible=folder.Enabled=!local&&client.Length>0;
        showClient.Visible=showClient.Enabled=local?localAddress.Length>0:client.Length>0;
        if(copied!=showClient)showClient.Text=local?"Copy address":"Copy path";
        packageName.ForeColor=ink;
        if(local){
            showClient.Left=folder.Left;
            showClient.Width=folder.Width;
            if(compact)showClient.Left=clientHeading.Parent.ClientSize.Width-Px(20)-showClient.Width;
            packageName.Text=localAddress.Length>0?localAddress:child!=null?"Waiting for a local address…":"Available on this computer only";
            package.Text=localAddress.Length>0?"Open this address in a browser on this PC.":"Start the host to get a local browser address.";
            hints.SetToolTip(package,localAddress);hints.SetToolTip(packageName,localAddress);
            return;
        }
        showClient.Width=compact?Px(116):folder.Width;
        showClient.Left=clientHeading.Parent.ClientSize.Width-Px(compact?20:24)-showClient.Width;
        if(client.Length>0){
            packageName.Text="Share only "+Path.GetFileName(client);
            package.Text=Path.GetDirectoryName(client);
            hints.SetToolTip(package,client);hints.SetToolTip(packageName,client);
        }else{
            packageName.Text=running?"Kite-Studio.exe is missing":"Share only Kite-Studio.exe";
            packageName.ForeColor=running?warning:ink;
            package.Text=running?"Rebuild the matching remote client for this host.":"Keep the host folder and API keys on this PC.";
            string help=running?@"Run windows\build-home.ps1 -RemoteSetup to rebuild the matching Windows client.":package.Text;
            hints.SetToolTip(package,help);hints.SetToolTip(packageName,help);
        }
    }
    void UpdateCaption(){
        if(pin.Length==0){
            caption.Text=stopping?"Closing the connection…":ready?"Choose New code to pair a device.":
                child==null?"Start the host to create a one-time code.":"Waiting for the host to issue a code…";
            return;
        }
        int remaining=600-(int)codeAge.Elapsed.TotalSeconds;
        if(remaining<=0){SetPin("");RefreshButtons();return;}
        caption.Text="Single use  ·  Expires in "+(remaining/60)+":"+(remaining%60).ToString("00");
    }
    void SetPinText(){
        ((CodeLabel)code).Empty=pin.Length==0;
        code.Text=pin.Length==0?"No code":pin;
        code.AccessibleName="One-time pairing code. "+code.Text;
        code.ForeColor=pin.Length>0?pinInk:dim;
        code.Invalidate();
    }
    void SetPin(string s){
        if(pin!=s){
            if(copied==copy)ResetFeedback();
            if(s.Length>0){codeAge.Restart();ticker.Start();}
            else {ticker.Stop();codeAge.Reset();}
        }
        pin=s;SetPinText();UpdateCaption();
    }
    static bool Displayable(string command){
        if(String.IsNullOrWhiteSpace(command)||command.Length>65536)return false;
        foreach(char c in command){
            // Reject control sequences that could conceal command text.
            if(char.IsControl(c)&&c!='\n'&&c!='\r'&&c!='\t')return false;
            if(char.GetUnicodeCategory(c)==System.Globalization.UnicodeCategory.Format)return false;
        }
        return true;
    }
    void Review(string id,string command){
        if(child==null||String.IsNullOrEmpty(id)||id.Length>256||
            !System.Text.RegularExpressions.Regex.IsMatch(id,@"\A[0-9A-Fa-f]+\z"))return;
        var requester=child;
        bool approved=false;
        try {
            if(stopping||requestClose||!ready||approvalDialog!=null||!Displayable(command))return;
            using(var ask=new Form{Text="Kite Host — review a shell command",Icon=Icon,
                StartPosition=FormStartPosition.CenterParent,BackColor=paper,ForeColor=ink,
                AutoScaleMode=AutoScaleMode.None,ClientSize=new Size(Px(702),Px(452)),MinimizeBox=false,
                ShowInTaskbar=false,Font=Face(14)})
            using(var expiry=new System.Windows.Forms.Timer{Interval=60000}){
                approvalId=id;approvalDialog=ask;DarkTitle(ask);
                ask.MinimumSize=ask.Size;
                Mark(ask,"terminal",22,13,orange);
                Txt(ask,"Run this command on your PC?",69,13,615,35,21,ink,true);
                var caution=Txt(ask,"This runs as your current Windows user. It can change files outside the project, access private data and contact the internet. Decline unless you understand the entire command.",22,51,657,54,14,ink);
                caution.Anchor=AnchorStyles.Top|AnchorStyles.Right|AnchorStyles.Left;
                var frame=Tile(ask,22,113,658,258,input,10,line);
                frame.Anchor=AnchorStyles.Top|AnchorStyles.Bottom|AnchorStyles.Left|AnchorStyles.Right;
                var body=Put(frame,new TextBox{ReadOnly=true,Multiline=true,WordWrap=true,MaxLength=0,
                    ScrollBars=ScrollBars.Vertical,BackColor=input,BorderStyle=BorderStyle.None,ForeColor=ink,Font=Face(15,false,true),
                    Text=command,AccessibleName="Complete proposed shell command"},13,13,632,232);
                body.Anchor=AnchorStyles.Top|AnchorStyles.Bottom|AnchorStyles.Left|AnchorStyles.Right;
                body.HandleCreated+=delegate{try{SetWindowTheme(body.Handle,"DarkMode_Explorer",null);}catch(DllNotFoundException){}};
                body.Select(0,0);
                var note=Txt(ask,"Automatically declined after 60 seconds.",22,390,342,39,13,muted);
                note.Anchor=AnchorStyles.Bottom|AnchorStyles.Left;
                var deny=Action(ask,"Decline",389,390,133,39,delegate{ask.DialogResult=DialogResult.Cancel;},true);
                var allow=Action(ask,"Allow once",536,390,144,39,delegate{ask.DialogResult=DialogResult.Yes;});
                deny.Anchor=allow.Anchor=AnchorStyles.Right|AnchorStyles.Bottom;
                ask.AcceptButton=deny;ask.CancelButton=deny;ask.ActiveControl=deny;
                expiry.Tick+=delegate{ask.DialogResult=DialogResult.Cancel;};
                expiry.Start();
                if(testing){
                    ask.Opacity=0;
                    ask.Shown+=delegate{ask.BeginInvoke((Action)delegate{
                        if(id=="123abcDEF")Snapshot(ask,"Host-review");
                        if(ask.AcceptButton!=deny||ask.CancelButton!=deny||body.Text!=command||
                            ask.ActiveControl!=deny||approvalId!=id){ask.DialogResult=DialogResult.Abort;return;}
                        if(id=="ca11Ed2"){
                            UpdateLine("{\"cancelApproval\":\"ca11ed2\"}");
                            if(ask.DialogResult!=DialogResult.None||approvalId!=id){ask.DialogResult=DialogResult.Abort;return;}
                            UpdateLine("{\"cancelApproval\":\"ca11Ed2\"}");
                            checkedCancel=ask.DialogResult==DialogResult.Cancel;
                            if(!checkedCancel)ask.DialogResult=DialogResult.Abort;
                        }else{
                            deny.PerformClick();
                            checkedDecline=ask.DialogResult==DialogResult.Cancel;
                        }
                    });};
                }
                approved=ask.ShowDialog(this)==DialogResult.Yes;
            }
        }catch{SetStatus("Kite declined a command that could not be displayed safely.",true);}
        finally {
            if(approvalDialog!=null&&approvalDialog.IsDisposed){approvalDialog=null;approvalId=null;}
            if(child==requester)Send((approved&&ready&&!stopping&&!requestClose?"allow ":"deny ")+id);
        }
    }
    void CancelReview(){
        if(approvalDialog!=null&&!approvalDialog.IsDisposed)approvalDialog.DialogResult=DialogResult.Cancel;
    }
    void UpdateLine(string line){
        if(line.Length>524288)return;
        Dictionary<string,object> msg;
        try{msg=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(line);}
        catch{return;}
        if(msg==null)return;
        object item;
        if(msg.TryGetValue("cancelApproval",out item)&&item is string&&approvalId!=null&&
            String.Equals(approvalId,(string)item,StringComparison.Ordinal))CancelReview();
        if(msg.TryGetValue("ready",out item)&&item is bool){
            ready=(bool)item;
            // The child has now confirmed that the relay matches this device's
            // configuration. Keep the private origin out of UI text and logs.
            hostAddress=ready&&current!=null&&current.remote&&!profile.LocalOnly?
                (testing?"https://kite.example.invalid":RemoteOrigin()):"";
            if(!ready){CancelReview();SetPin("");}
            else UpdateCaption();
        }
        if(msg.TryGetValue("status",out item)&&item is string&&!failed){
            SetStatus((string)item);
            if(current!=null&&current.remote){
                if(status.Text.StartsWith("Reconnecting to OpenTunnel",StringComparison.Ordinal))reconnecting=true;
                else if(status.Text.EndsWith("Ready for pairing.",StringComparison.Ordinal))reconnecting=false;
            }
            if(current!=null&&!current.remote&&ready){
                var local=System.Text.RegularExpressions.Regex.Match(status.Text,@"http://127\.0\.0\.1:([1-9][0-9]{0,4})\z");
                if(local.Success&&Int32.Parse(local.Groups[1].Value)<=65535){localAddress=local.Value;SetClient("");}
            }
        }
        if(msg.TryGetValue("paired",out item)&&item is int)count.Text=item.ToString()+" paired";
        if(msg.TryGetValue("client",out item)&&item is string)SetClient(Clean((string)item));
        // The bridge may report partial updates. Do not trust arbitrary text,
        // assume a provider balance, or truncate the count to a reduced limit.
        if(msg.TryGetValue("attempts",out item)&&item is int&&(int)item>=0)attempts=(int)item;
        if(msg.TryGetValue("allowance",out item)&&item is int&&(int)item>=1&&(int)item<=500)allowance=(int)item;
        if(msg.TryGetValue("modelState",out item)&&item is string&&stateText.ContainsKey((string)item)){
            modelState=(string)item;
            if(modelState=="unavailable")attempts=-1;
        }
        if(!stopping&&msg.TryGetValue("code",out item)&&item is string)SetPin(Clean((string)item));
        if(msg.TryGetValue("error",out item)&&item is string&&((string)item).Length>0){
            failed=true;SetStatus((string)item,true);
        } else if(ready){
            failed=false;
            if(msg.TryGetValue("ready",out item)&&item is bool&&(bool)item)CommitReadyProfile();
        }
        RefreshButtons();
        object command;
        if(msg.TryGetValue("approval",out item)&&item is string)
            Review((string)item,msg.TryGetValue("command",out command)?command as string:null);
    }
    static void WriteLine(Process p,string s){
        byte[] input=Encoding.UTF8.GetBytes(s+"\n");
        try{p.StandardInput.BaseStream.Write(input,0,input.Length);p.StandardInput.BaseStream.Flush();}
        finally{Array.Clear(input,0,input.Length);}
    }
    void Send(string s) {
        try{if(child!=null)WriteLine(child,s);}
        catch{SetStatus("The service is no longer accepting commands.",true);}
    }
    void Stop(bool close){
        if(close)requestClose=true;
        if(stopping||child==null)return;
        stopping=true;SetStatus("Closing the connection…");
        CancelReview();
        SetPin("");RefreshButtons();
        Process p=child;Send("stop");
        var guard=new System.Windows.Forms.Timer{Interval=6500};
        guard.Tick+=delegate{guard.Stop();guard.Dispose();if(child==p){Terminate();Finished(p);}};
        guard.Start();
    }
    void Terminate(){
        try{if(job!=null){job.Dispose();job=null;}}catch{}
        try{if(child!=null&&!child.HasExited)child.Kill();}catch{}
    }
    void Finished(Process p){
        if(child!=p)return;
        bool stop=stopping;
        ready=stopping=commitPending=reconnecting=false;
        CancelReview();
        child=null;
        if(job!=null){job.Dispose();job=null;}
        p.Dispose();
        if(localAddress.Length>0){localAddress="";SetClient("");}
        current=null;hostAddress="";mask.Clear();SetPin("");count.Text="0 paired";RefreshButtons();
        if(!failed)SetStatus(stop?"Host stopped. All connections are closed.":"Host exited. Check the configuration and restart.",!stop);
        if(requestClose)Close();
        else if(enterKey){
            enterKey=false;
            if(canRestore&&RestoreSaved())model.Focus();
            else{
                secret.Focus();
            if(!canRestore)SetStatus("Enter a coding key, choose Start live, then pair each device with a fresh code.");
            }
        }
    }
    protected override void Dispose(bool disposing){
        if(disposing){ticker.Dispose();feedback.Dispose();hints.Dispose();Terminate();if(child!=null){child.Dispose();child=null;}}
        base.Dispose(disposing);
    }

    static void Snapshot(Form w,string suffix){
        if(String.IsNullOrEmpty(testOutput))return;
        using(var render=new Bitmap(w.Width,w.Height)){
            w.DrawToBitmap(render,new Rectangle(Point.Empty,w.Size));
            var origin=w.PointToScreen(Point.Empty);
            var crop=new Rectangle(origin.X-w.Left,origin.Y-w.Top,w.ClientSize.Width,w.ClientSize.Height);
            using(var client=render.Clone(crop,render.PixelFormat)){
                client.Save(Path.Combine(testOutput,suffix+".png"), System.Drawing.Imaging.ImageFormat.Png);
            }
        }
    }
    static string testOutput="";
    static void Require(bool ok,string message){
        if(!ok)throw new InvalidOperationException(message);
    }
    static void CheckBounds(Control p){
        foreach(Control c in p.Controls){
            if(!c.Visible)continue;
            // The native dropdown and the numeric stepper are intentionally
            // inset in themed clips to hide their native chrome.
            if(!(c is SelectBox)&&!(c is NumericUpDown)){
                Require(c.Left>=0&&c.Top>=0&&c.Right<=p.ClientSize.Width+1&&c.Bottom<=p.ClientSize.Height+1,
                    c.GetType().Name+" "+c.Text+" falls outside "+p.GetType().Name);
            }
            if(c is Panel)CheckBounds(c);
            if(c is KeyButton || c is Switch){
                var b=c as KeyButton;
                float reserve=b!=null?(String.IsNullOrEmpty(b.Symbol)?0:24)*b.Unit:
                    44*((Switch)c).Unit;
                var size=TextRenderer.MeasureText(c.Text,c.Font,Size.Empty,TextFormatFlags.NoPadding|TextFormatFlags.SingleLine|TextFormatFlags.NoPrefix);
                Require(size.Width+reserve<=c.Width+1&&size.Height<=c.Height+1,"Control text clipped: "+c.Text);
            }
            if(c is TypeLabel && !(c is CodeLabel) && c.Text.Length>0){
                var flags=TextFormatFlags.NoPadding|TextFormatFlags.NoPrefix;
                flags|=c.Height<c.Font.Height*1.8?TextFormatFlags.SingleLine:TextFormatFlags.WordBreak;
                var size=TextRenderer.MeasureText(c.Text,c.Font,new Size(c.Width,500),flags);
                Require(size.Height<=c.Height+1&&size.Width<=c.Width+1,"Label clipped: "+c.Text+" "+size+" vs "+c.Size);
            }
        }
    }
    static void VerifyModelChoices(HostWindow w){
        var box=w.model;
        Require(box.DropDownStyle==ComboBoxStyle.DropDown&&box.MaxLength==129,"Custom IDs unavailable");
        for(int i=0;i<providerIds.Length;i++){
            w.provider.SelectedIndex=i;
            Require(box.SelectedIndex==0&&box.Text==defaultModels[i],"Wrong provider default");
            var ids=new HashSet<string>();
            foreach(string id in box.Items){
                Require(ids.Add(id),"Duplicate model option");
                for(int other=0;other<providerIds.Length;other++)
                    if(other!=i)Require(id!=defaultModels[other]&&!efforts[providerIds[other]].ContainsKey(id),"Wrong provider list");
            }
            var catalog=efforts[providerIds[i]];
            foreach(string id in catalog.Keys)Require(ids.Contains(id),"Missing model "+id);
            w.secret.Text="synthetic-coding-key";
            foreach(string id in ids){
                box.SelectedIndex=box.Items.IndexOf(id);
                var settings=w.ReadInputs(false);
                Require(settings.model==id&&settings.key=="synthetic-coding-key","Model selection changed credentials or ID");
                string[] levels;
                if(!catalog.TryGetValue(id,out levels))levels=new string[0];
                Require(String.Join(",",w.Levels())==String.Join(",",levels),"Wrong reasoning choices");
                Require(w.level=="default"&&!w.deviceChoice,"Previous model reasoning retained");
                if(levels.Length>0)w.SetEffort(levels[0],true);
            }
            var custom=w.ReadInputs(false);
            custom.model="Team.Model-V2";
            w.ApplySaved(custom);
            Require((string)box.SelectedItem==custom.model&&w.level=="default"&&!w.deviceChoice,"Custom model restore");
            int savedIndex=box.SelectedIndex;
            box.SelectedIndex=0;
            box.SelectedIndex=savedIndex;
            Require(w.ReadInputs(false).model==custom.model,"Custom model unavailable after switching");
        }
        w.provider.SelectedIndex=0;
    }
    static void VerifyLayout(float scale,int width,int height,string suffix,bool local=false){
        using(var w=new HostWindow(new string[0],true,scale,width,height)){
            w.ShowInTaskbar=false;w.Opacity=0;w.Show();Application.DoEvents();
            Require(!w.VerticalScroll.Visible&&!w.HorizontalScroll.Visible,"Scrolling required at "+suffix);
            Require(w.ClientSize.Width+24*scale<=width+1&&w.ClientSize.Height+49*scale<=height+1,"Screen overflow at "+suffix);
            VerifyModelChoices(w);
            using(var edit=w.ReasoningDialog()){
                edit.Opacity=0;edit.Show(w);Application.DoEvents();
                CheckBounds(edit);Snapshot(edit,"Host-reasoning-"+suffix);
                foreach(Control c in edit.Controls){
                    if(c is RadioButton && c.Text=="Extra high")((RadioButton)c).Checked=true;
                    if(c is Switch)((Switch)c).Checked=true;
                }
                edit.AcceptButton.PerformClick();edit.Close();
            }
            var selected=w.ReadInputs(false);
            Require(selected.effort=="xhigh" && selected.allowEffort && w.ReadInputs(true).effort=="default" && !w.ReadInputs(true).allowEffort,"Reasoning inputs");
            w.model.Text="unknown";Require(w.level=="default" && !w.deviceChoice,"Unknown model reset");
            w.ApplySaved(selected);Require(w.level=="xhigh" && w.deviceChoice,"Reasoning restore");
            CheckBounds(w);
            w.provider.SelectedIndex=2;
            using(var edit=w.ReasoningDialog()){
                edit.Opacity=0;edit.Show(w);Application.DoEvents();
                CheckBounds(edit);Snapshot(edit,"Host-automatic-"+suffix);
                edit.AcceptButton.PerformClick();edit.Close();
            }
            Require(w.model.Text=="kimi-k3.2-flash" && w.Levels().Length==3 && w.level=="default" && !w.deviceChoice,"Go thinking choices");
            w.SetEffort("max",true);
            Require(w.ReadInputs(false).effort=="max" && w.ReadInputs(false).allowEffort,"Go reasoning");
            w.provider.SelectedIndex=1;
            w.provider.SelectedIndex=2;
            Require(w.model.Text=="kimi-k3"&&w.ReadInputs(false).provider=="opencode-go"&&
                w.openKey.Text=="Go console  ↗"&&w.billing.Text.Contains("Use balance"),"Go selection");
            w.secret.Text="sample-go-credential-for-ui-test-only";
            w.art.Text="sample-art-credential-for-ui-test-only";
            w.model.Text="test-model";
            var saved=w.ReadInputs(false);
            var demo=w.ReadInputs(true);
            Require(demo.key==""&&demo.artKey=="","Demo captured a credential");
            w.provider.SelectedIndex=1;
            Require(w.secret.TextLength==0&&!w.secret.CanUndo&&w.art.Text==saved.artKey&&w.model.Text==defaultModels[1],"Claude isolation");
            w.secret.Text="synthetic-claude";
            w.provider.SelectedIndex=0;
            Require(w.secret.TextLength==0&&!w.secret.CanUndo&&w.model.Text==defaultModels[0],"OpenAI isolation");
            w.secret.Text="synthetic-openai";
            w.provider.SelectedIndex=2;
            Require(w.secret.TextLength==0&&!w.secret.CanUndo,"Go isolation");
            bool rejected=false;
            try{w.ApplySaved(new Settings{provider="unknown",key="synthetic-failure"});}catch(InvalidDataException){rejected=true;}
            Require(rejected&&w.secret.TextLength==0,"Unknown provider accepted");
            saved.provider=" Opencode-Go ";w.ApplySaved(saved);
            Require(w.model.Text=="test-model"&&w.secret.Text==saved.key&&w.art.Text==saved.artKey&&
                w.secret.UseSystemPasswordChar&&w.art.UseSystemPasswordChar&&w.ReadInputs(false).provider=="opencode-go","Restoring a Go profile");
            w.mask.Add(saved.key);w.mask.Add(saved.artKey);w.SetStatus(saved.key+"/"+saved.artKey);
            Require(w.status.Text=="[hidden]/[hidden]"&&w.hints.GetToolTip(w.status)==w.status.Text,"Masked status");
            w.model.Text="kimi-k3";w.remote.Checked=!local;
            w.SetStatus(ScopeNote);
            Require(!w.copyHost.Visible&&!w.copyHost.Enabled,"Offline address control");
            CheckBounds(w);
            Snapshot(w,"Host-Go-"+suffix);
            w.Launch(true);
            Require(WaitFor(()=>w.ready&&w.pin=="TEST-CODE"),"Synthetic child did not start");
            Require(w.copyHost.Visible==!local&&w.copyHost.Enabled==!local,"Incorrect address availability");
            if(!local){
                w.copyHost.PerformClick();
                Require(w.testClipboard=="https://kite.example.invalid"&&w.copyHost.Text=="Copied","Address clipboard");
                w.copy.PerformClick();
                Require(w.testClipboard==w.pin&&w.copyHost.Text=="Copy host address"&&w.copy.Text=="Copied","Address and code feedback");
                w.ResetFeedback();
            }
            if(local)Require(w.localAddress=="http://127.0.0.1:45678"&&!w.folder.Visible&&w.showClient.Enabled&&w.showClient.Text=="Copy address","Local address");
            else w.UpdateLine("{\"status\":\"Demo · no billing. Ready for pairing.\",\"client\":\"C:\\\\Users\\\\Example\\\\Kite Studio\\\\Kite-Studio.exe\"}");
            w.SetPin("37DA-82CF-95AC-4B12");
            foreach(int i in new[]{1,2,0}){
                w.appearance.SelectedIndex=i;Application.DoEvents();
                Require(scene==i&&w.BackColor==colors[i][3]&&w.options.BackColor==colors[i][5]&&
                    w.code.ForeColor==colors[i][12]&&w.pin=="37DA-82CF-95AC-4B12"&&w.copy.Enabled&&
                    !w.secret.Visible&&!w.art.Visible&&!w.options.Enabled&&w.secret.Text==saved.key,"Scene changed state");
                CheckBounds(w);
                Snapshot(w,"Host-"+scenes[i]+"-"+suffix);
            }
            w.Stop(false);
            Require(WaitFor(()=>w.child==null&&w.options.Enabled&&w.localAddress==""&&!w.copy.Enabled&&
                w.hostAddress==""&&!w.copyHost.Enabled&&!w.copyHost.Visible),"Stop did not reset views");
            Require(w.secret.UseSystemPasswordChar&&w.art.UseSystemPasswordChar&&w.secret.Visible&&w.art.Visible&&
                w.secret.Text==saved.key&&w.model.Text=="kimi-k3","Fields lost after changing theme");
            VerifySession(w,local,suffix);
        }
    }
    static void VerifySession(HostWindow w,bool local,string suffix){
        w.secret.Text=sampleKey;w.art.Clear();
        foreach(string model in new[]{"","opencode-go/kimi-k3","bad id","_invalid",new string('z',129)}){
            w.model.Text=model;w.Launch(false);
            Require(w.child==null&&w.model.ContainsFocus&&w.status.Text.Contains("model ID"),"Incorrect Go model validation");
        }
        w.model.Text="kimi-k3";w.secret.Text="synthetic spacing error";w.Launch(false);
        Require(w.child==null&&w.secret.Focused&&!w.status.Text.Contains("synthetic"),"Coding key focus");
        w.secret.Text=sampleKey;w.art.Text="invalid";w.Launch(false);
        Require(w.child==null&&w.art.Focused,"Optional picture key focus");
        w.art.Clear();w.Launch(false);
        Require(WaitFor(()=>w.ready&&w.pin=="TEST-CODE")&&w.attempts==0&&w.modelState=="idle"&&
            w.session.Visible&&!w.options.Visible&&w.sessionHeading.Text=="OpenCode Go"&&w.console.Enabled&&
            w.console.Visible&&w.sessionModel.Text.Contains("kimi-k3")&&w.sign.Text==(local?"Local":"Online"),"Missing session details");
        if(!local){
            w.UpdateLine("{\"client\":\"\"}");
            Require(!w.folder.Visible&&!w.showClient.Visible&&w.packageName.Text.Contains("missing")&&w.copyHost.Enabled,"Missing client instruction");
            CheckBounds(w);
            Snapshot(w,"Host-missing-"+suffix);
            w.UpdateLine("{\"client\":\"C:\\\\Users\\\\Example\\\\Kite Studio\\\\Kite-Studio.exe\"}");
            Require(w.packageName.Text=="Share only Kite-Studio.exe"&&w.showClient.Enabled&&w.folder.Enabled,"Sharing controls");
        }
        w.SetPin("37DA-82CF-95AC-4B12");
        CheckBounds(w);
        w.UpdateLine("{\"attempts\":8,\"modelState\":\"contacting\"}");
        w.UpdateLine("{\"paired\":1,\"modelState\":\"accepted\"}");
        Require(w.sessionLimit.Text=="8 / 30"&&w.fill.Width>0&&w.fill.Width<w.track.Width&&
            w.attempts==8&&w.allowance==30&&w.modelState=="accepted","Partial counter update");
        CheckBounds(w);
        Snapshot(w,"Host-active-"+suffix);
        if(suffix=="desktop")Snapshot(w,"Host-live");
        w.UpdateLine("{\"attempts\":-2,\"allowance\":0,\"modelState\":\"raw token\"}");
        Require(w.modelState=="accepted"&&w.attempts==8&&w.allowance==30,"Invalid session update");
        foreach(string state in stateText.Keys){
            w.UpdateLine("{\"attempts\":35,\"modelState\":\""+state+"\"}");
            Require(w.sessionState.Text==stateText[state][0],"Wrong model status");
            if(state=="unavailable")Require(!w.track.Visible&&w.sessionLimit.Text=="Unavailable","Unknown usage");
            else Require(w.fill.Width==w.track.Width&&w.sessionLimit.Text=="35 / 30","Limit below current usage");
            CheckBounds(w);
        }
        w.UpdateLine("{\"attempts\":10,\"modelState\":\"rejected\"}");
        string original=w.status.Text;
        w.SetStatus("Synthetic connection warning",true);
        w.Copied(w.copy);
        Require(w.status.Text=="Synthetic connection warning"&&w.status.ForeColor==warning&&w.copy.Text=="Copied","Copy hid a status message");
        w.SetStatus(original);
        w.ResetFeedback();
        Require(w.copy.Text=="Copy code","Missing copy reset");
        w.appearance.SelectedIndex=1;
        CheckBounds(w);
        Snapshot(w,"Host-rejected-"+suffix);
        w.UpdateLine("{\"attempts\":0,\"allowance\":20,\"modelState\":\"idle\"}");
        Require(w.fill.Width==0&&w.sessionLimit.Text=="0 / 20","Daily reset");
        w.Stop(false);Require(WaitFor(()=>w.child==null),"Session stop");
        if(suffix=="small"||suffix=="desktop"){
            w.provider.SelectedIndex=1;w.secret.Text=sampleKey;w.art.Text=sampleArtKey;w.Launch(false);
            Require(WaitFor(()=>w.ready&&w.pin=="TEST-CODE")&&w.sessionHeading.Text=="Claude API"&&
                w.console.Text==keyLinks[1]&&w.sessionModel.Text.Contains(defaultModels[1])&&
                w.sessionPictures.Text.Contains("Separate billing")&&w.attempts==0&&w.allowance==30&&
                w.modelState=="idle","New provider retained a previous session");
            w.UpdateLine("{\"attempts\":0,\"modelState\":\"unavailable\"}");
            Require(!w.track.Visible&&w.sessionLimit.Text=="Unavailable","Unknown count displayed as zero");
            w.SetPin("37DA-82CF-95AC-4B12");
            CheckBounds(w);
            Snapshot(w,"Host-Claude-"+suffix);
            w.Stop(false);Require(WaitFor(()=>w.child==null),"Alternate session stop");
        }
    }
    static void VerifyPreferences(){
        // Exercise only temporary, fictional files. Never inspect the actual
        // installation, saved profile, appearance, or connection in test mode.
        string path=String.IsNullOrEmpty(testOutput)?Path.GetTempFileName():Path.Combine(testOutput,Guid.NewGuid().ToString("N")+".tmp");
        try{
            for(int i=0;i<scenes.Length;i++){
                WriteScene(path,i);
                Require(ReadScene(path)==i,"Scene round-trip");
            }
            File.WriteAllText(path,"Unknown");Require(ReadScene(path)==0,"Default scene");
            foreach(string malformed in new[]{"","invalid","{}","{\"origin\":17}","{\"origin\":\"http://example.invalid\"}",
                "{\"origin\":\"https://example.invalid/not-origin\"}","{\"origin\":\"https://127.0.0.1\"}",
                "{\"origin\":\"https://user@example.invalid\"}","{\"origin\":\"https://example.invalid?secret\"}",
                "{\"origin\":\"https://example.invalid#secret\"}"}){
                File.WriteAllText(path,malformed);
                Require(RemoteOrigin(path,path+".absent")=="","Invalid configuration accepted");
            }
            File.WriteAllText(path,"{\"origin\":\"https://example.invalid\"}");
            Require(RemoteOrigin(path,path+".absent")=="https://example.invalid","Valid origin not recognized");
            Require(RemoteOrigin(path,path)=="","Local-only marker ignored");
            Require(String.Join(" ",DefaultArguments(true,true,true))=="--start --remote"&&
                String.Join(" ",DefaultArguments(true,true,false))=="--demo --remote"&&
                String.Join(" ",DefaultArguments(false,true,true))=="--demo"&&
                String.Join(" ",DefaultArguments(false,false,false))=="--demo","Incorrect startup defaults");
        }finally{File.Delete(path);}
        Require(RemoteOrigin(path,path+".absent")=="","Missing configuration accepted");
    }
    const string sampleKey="verify-profile-key-synthetic";
    const string sampleArtKey="verify-picture-key-synthetic";
    static void VerifyProfiles(){
        var remoteProfile=new Profile(false,true);
        var localProfile=new Profile(true,true);
        Require(localProfile.SettingsName!=remoteProfile.SettingsName&&
            localProfile.AppearanceName!=remoteProfile.AppearanceName,"Local profile overlaps the configured profile");
        remoteProfile.Store(new Settings{provider="anthropic",key="fixture-remote-key-only",model="fixture-model",remote=true});
        localProfile.Store(new Settings{provider="opencode-go",key=sampleKey,model="kimi-k3",remote=true});
        using(var w=new HostWindow(new[]{"--demo","--remote"},true,1.5f,1366,696,localProfile)){
            w.ShowInTaskbar=false;w.Opacity=0;w.Show();
            Require(WaitFor(()=>w.ready&&w.localAddress!="")&&!w.remote.Checked&&!w.remote.Enabled&&
                w.secret.TextLength==0&&w.demo.Text=="Load saved key","Local demo restored credentials or permitted remote");
            Require(w.child.StartInfo.EnvironmentVariables["KITE_HOST_SCOPE"]=="local-only","Public build selected configured store");
            CheckBounds(w);Snapshot(w,"Host-local-saved");
            w.demo.PerformClick();
            Require(WaitFor(()=>w.child==null&&w.secret.Text==sampleKey)&&w.provider.SelectedIndex==2&&
                !w.remote.Checked&&w.restore.Visible&&w.secret.UseSystemPasswordChar,"Explicit restoration did not stay local");
            CheckBounds(w);Snapshot(w,"Host-local-restored");
            w.model.Text="verify-boot-failure";w.Launch(false);
            Require(WaitFor(()=>w.child==null)&&w.status.Text=="Synthetic startup failure"&&
                localProfile.Load().model=="kimi-k3","Failed boot replaced saved settings or swallowed error");
            w.remember.Checked=false;w.model.Text="verify-wait";w.Launch(false);
            Require(WaitFor(()=>w.status.Text=="Waiting for test stop"),"Unable to hold launch");
            w.Stop(false);
            Require(WaitFor(()=>w.child==null)&&localProfile.Exists&&localProfile.Load().model=="kimi-k3","Interrupted boot removed settings");
            w.remember.Checked=true;w.model.Text="verify-live";w.Launch(false);
            Require(WaitFor(()=>w.ready)&&localProfile.Load().model=="verify-live"&&!localProfile.Load().remote,"Ready did not commit the current profile");
            w.Stop(false);Require(WaitFor(()=>w.child==null),"Live stop failed");
            w.remember.Checked=false;w.Launch(false);
            Require(WaitFor(()=>w.ready)&&!localProfile.Exists,"Successful opt-out did not remove local settings");
            w.Stop(false);Require(WaitFor(()=>w.child==null),"Opt-out stop failed");
            Require(remoteProfile.Load().provider=="anthropic"&&remoteProfile.Load().remote&&
                remoteProfile.Load().key=="fixture-remote-key-only","Local demo affected remote profile");
        }
        using(var w=new HostWindow(new[]{"--demo","--remote"},true,1.25f,1366,708,remoteProfile)){
            w.ShowInTaskbar=false;w.Opacity=0;w.Show();
            Require(WaitFor(()=>w.ready&&w.pin!="")&&w.secret.TextLength==0,"Demo read configured secrets");
            w.UpdateLine("{\"status\":\"Reconnecting to OpenTunnel…\"}");
            Require(w.sign.Text=="Retrying"&&!w.copy.Enabled&&!w.pair.Enabled&&!w.copyHost.Enabled&&w.revoke.Enabled,"Reconnect left stale pairing controls");
            w.UpdateLine("{\"status\":\"Demo · no billing. Ready for pairing.\"}");
            Require(w.sign.Text=="Demo"&&w.copy.Enabled&&w.pair.Enabled&&w.copyHost.Enabled,"Reconnect did not restore controls");
            w.Stop(false);Require(WaitFor(()=>w.child==null),"Demo stop failed");
            w.restore.PerformClick();
            Require(w.provider.SelectedIndex==1&&w.secret.Text==remoteProfile.Load().key&&w.remote.Checked&&
                w.model.Text=="fixture-model","Stopped host could not restore current provider");
            w.remote.Checked=false;w.Launch(true);
            Require(WaitFor(()=>w.ready&&w.localAddress!="")&&!w.copyHost.Visible&&!w.copyHost.Enabled&&w.hostAddress==""&&
                w.child.StartInfo.EnvironmentVariables["KITE_HOST_SCOPE"]=="configured","Disabling the tunnel changed the configured workspace");
            w.Stop(false);Require(WaitFor(()=>w.child==null),"Local preview stop failed");
            w.forget.PerformClick();
            Require(!remoteProfile.Exists&&w.secret.TextLength==0&&!w.secret.CanUndo&&!w.restore.Visible,"Forget left recoverable keys");
        }
    }
    static int Verify(){
        VerifyPreferences();
        VerifyProfiles();
        VerifyLayout(1f,1366,728,"100");
        VerifyLayout(1.25f,1366,708,"125");
        VerifyLayout(1.5f,1366,696,"150");
        VerifyLayout(1.5f,1280,648,"local",true);
        VerifyLayout(1.25f,1024,580,"small");
        VerifyLayout(1.25f,1920,1020,"desktop");
        if(!String.IsNullOrEmpty(testOutput)){
            using(var artboard=new HostWindow(new string[0],true,1f)){
                artboard.ShowInTaskbar=false;artboard.Opacity=0;artboard.Show();
                Application.DoEvents();
                Snapshot(artboard,"Host-offline");
            }
        }
        if(Displayable("sample\0hidden")||Displayable("\u202Ehidden")||!Displayable("first\nsecond & third"))return 11;
        var mock=new Settings{provider="anthropic",model="mock-model",key="this-is-only-a-test-value",artKey="dummy-test-data",remote=true};
        try {
            byte[] locked=Settings.Seal(mock);
            var value=Settings.Unseal(locked);
            if(Encoding.UTF8.GetString(locked).Contains(mock.key)||value.key!=mock.key||value.artKey!=mock.artKey||!value.remote||value.daily!=30)return 2;
        }catch(CryptographicException){}
        using(var w=new HostWindow(new string[0],true)){
            w.mask.Add(mock.key);
            w.UpdateLine("{\"status\":\""+mock.key+"\",\"code\":\"1234-TEST\",\"ready\":true,\"paired\":2,\"client\":\"C:\\\\Test\\\\Client.zip\"}");
            if(w.status.Text.Contains(mock.key)||w.pin!="1234-TEST"||!w.ready||w.count.Text!="2 paired"||w.client.Length==0)return 3;
            w.UpdateLine("{\"code\":\"\",\"paired\":0}");
            if(w.pin.Length!=0||w.count.Text!="0 paired")return 4;
            using(var bmp=new Bitmap(w.Width,w.Height))w.DrawToBitmap(bmp,w.ClientRectangle);
        }
        using(var w=new HostWindow(new string[]{"--demo","--remote"},true)){
            w.ShowInTaskbar=false;w.Opacity=0;w.Show();
            if(!WaitFor(()=>w.ready&&w.pin=="TEST-CODE"&&w.client.Length>0))return 6;
            if(!w.remote.Checked||w.demo.Text!="Enter key"||!w.demo.Enabled||w.secret.Text.Length>0)return 7;
            if(!String.IsNullOrEmpty(testOutput)){
                w.UpdateLine("{\"status\":\"Demo · no billing. Ready for pairing.\",\"client\":\"C:\\\\Users\\\\Example\\\\Kite Studio\\\\Kite-Studio.exe\",\"code\":\"37DA-82CF-95AC-4B12\"}");
                Application.DoEvents();Snapshot(w,"Host-demo");
            }
            w.Send("test-review");
            if(!WaitFor(()=>w.status.Text=="Declined safely"&&w.approvalDialog==null&&w.approvalId==null&&w.checkedDecline))return 12;
            w.Send("test-cancel");
            if(!WaitFor(()=>w.status.Text=="Canceled safely"&&w.approvalDialog==null&&w.approvalId==null&&w.checkedCancel))return 14;
            w.Send("pair");
            if(!WaitFor(()=>w.pin=="TEST-AGAIN"))return 8;
            w.Send("revoke");
            if(!WaitFor(()=>w.pin==""))return 9;
            w.demo.PerformClick();
            if(!WaitFor(()=>w.child==null&&w.options.Enabled&&w.begin.Text=="Start live"))return 10;
            if(!w.secret.Visible||!w.secret.UseSystemPasswordChar||!w.art.Visible||
                !w.art.UseSystemPasswordChar||!w.provider.Visible||!w.calls.Visible)return 13;
        }
        return 0;
    }
    static bool WaitFor(Func<bool> f){
        var timer=Stopwatch.StartNew();
        while(timer.ElapsedMilliseconds<4000){Application.DoEvents();if(f())return true;Thread.Sleep(20);}
        return false;
    }
    static int FakeChild(bool preview){
        using(var reader=new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false),false))
        using(var writer=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false))){
            writer.AutoFlush=true;
            var cfg=new JavaScriptSerializer().Deserialize<Settings>(reader.ReadLine());
            if(cfg.key!=""||cfg.artKey!=""){
                // Only explicit synthetic profiles used by the controller tests.
                // No provider, runtime, network or credential storage involved.
                bool secondary=cfg.provider=="anthropic"&&cfg.artKey==sampleArtKey&&cfg.model==defaultModels[1];
                if(cfg.key!=sampleKey||!secondary&&(cfg.artKey!=""||cfg.provider!="opencode-go"))return 1;
                if(cfg.model=="verify-boot-failure"){
                    writer.WriteLine("{\"ready\":false,\"error\":\"Synthetic startup failure\"}");
                    return 1;
                }
                if(cfg.model=="verify-wait"){
                    writer.WriteLine("{\"status\":\"Waiting for test stop\"}");
                    if(reader.ReadLine()!="stop")return 1;
                    writer.WriteLine("{\"ready\":true}");
                    return 0;
                }
                if(!secondary&&cfg.model!="verify-live"&&cfg.model!="kimi-k3")return 1;
                writer.WriteLine("{\"attempts\":0,\"allowance\":30,\"modelState\":\"idle\"}");
            }
            string status=(cfg.key==""?"Demo · no billing. ":"Live · OpenCode. ")+(cfg.remote?"Ready for pairing.":"Local only at http://127.0.0.1:45678");
            writer.WriteLine(new JavaScriptSerializer().Serialize(new {ready=true,status,client=cfg.remote?@"C:\Test\Kite-Studio.exe":""}));
            writer.WriteLine("{\"code\":\"TEST-CODE\"}");
            string line;
            while((line=reader.ReadLine())!=null){
                if(line=="test-review"){
                    var sample = !preview?new string('x',1800)+" & test fixture":"Write-Output 'Example project'";
                    writer.WriteLine(new JavaScriptSerializer().Serialize(new {approval="123abcDEF",command=sample}));
                }
                if(line=="deny 123abcDEF")writer.WriteLine("{\"status\":\"Declined safely\"}");
                if(line=="test-cancel")writer.WriteLine("{\"approval\":\"ca11Ed2\",\"command\":\"Write-Output 'Canceled test'\"}");
                if(line=="deny ca11Ed2")writer.WriteLine("{\"status\":\"Canceled safely\"}");
                if(line=="pair")writer.WriteLine("{\"code\":\"TEST-AGAIN\"}");
                if(line=="revoke")writer.WriteLine("{\"code\":\"\"}");
                if(line=="stop")return 0;
            }
            return 1;
        }
    }
    static string RemoteOrigin(string file,string localMarker){
        try{
            var f=new FileInfo(file);
            if(File.Exists(localMarker)||!f.Exists||f.Length>16384)return "";
            var saved=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(file));
            object raw;Uri origin;
            if(saved!=null && saved.TryGetValue("origin",out raw)&&raw is string&&
                Uri.TryCreate((string)raw,UriKind.Absolute,out origin)&&origin.Scheme==Uri.UriSchemeHttps&&
                !origin.IsLoopback&&origin.UserInfo.Length==0&&origin.Host.Length>0&&
                origin.GetLeftPart(UriPartial.Authority)==(string)raw)return (string)raw;
        }catch(IOException){}catch(UnauthorizedAccessException){}catch(ArgumentException){}catch(InvalidOperationException){}
        catch(FormatException){}catch(OverflowException){}
        return "";
    }
    static string RemoteOrigin(){
        var connection=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Kite Studio","Host","connection.json");
        return RemoteOrigin(connection,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"local-only.txt"));
    }
    static string[] DefaultArguments(bool configured,bool bundled,bool saved){
        if(!configured)return new[]{"--demo"};
        if(!bundled)return new string[0];
        return saved?new[]{"--start","--remote"}:new[]{"--demo","--remote"};
    }
    [STAThread]
    static int Main(string[] args){
        if(Array.IndexOf(args,"--pipe-test-child")>=0){
            try{return FakeChild(Array.IndexOf(args,"--preview")>=0);}catch{return 1;}
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if(Array.IndexOf(args,"--verify")>=0){
            try{
                if(args.Length==2&&args[0]=="--verify")testOutput=args[1];
                return Verify();
            }catch(Exception e){if(testOutput.Length>0)File.WriteAllText(Path.Combine(testOutput,"failure.log"),e.ToString());return 5;}
        }
        bool first;
        using(var only=new Mutex(true,"Local\\KiteStudioHomeController",out first)){
            if(!first){
                MessageBox.Show("Kite Host is already running. Open it from your taskbar.","Kite Host",MessageBoxButtons.OK,MessageBoxIcon.Information);
                return 0;
            }
            bool configured=RemoteOrigin().Length>0;
            var profile=new Profile(!configured,false);
            if(args.Length==0)
                args=DefaultArguments(configured,File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Kite-Studio.exe")),configured&&profile.Exists);
            using(var main=new HostWindow(args,false,storage:profile)){Application.Run(main);}
        }
        return 0;
    }
}
