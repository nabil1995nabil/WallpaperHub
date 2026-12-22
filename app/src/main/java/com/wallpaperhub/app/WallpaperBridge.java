package com.wallpaperhub.app;
import android.app.WallpaperManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
public class WallpaperBridge {
    private final Context context;
    public WallpaperBridge(Context context) { this.context = context.getApplicationContext(); }
    @JavascriptInterface
    public void setWallpaper(String imageUrl) {
        new Thread(() -> {
            try {
                URL url = new URL(imageUrl);
                if (!"https".equalsIgnoreCase(url.getProtocol())) throw new Exception("https only");
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(15000); conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "WallpaperHubAndroid/1.0");
                try (InputStream in = conn.getInputStream()) {
                    Bitmap bitmap = BitmapFactory.decodeStream(in);
                    if (bitmap == null) throw new Exception("empty image");
                    WallpaperManager wm = WallpaperManager.getInstance(context);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                        wm.setBitmap(bitmap, null, true, WallpaperManager.FLAG_SYSTEM | WallpaperManager.FLAG_LOCK);
                    } else { wm.setBitmap(bitmap); }
                }
                toast("تم تعيين الخلفية بنجاح");
            } catch (Exception e) { toast("تعذر تعيين الخلفية، حاول مرة أخرى"); }
        }).start();
    }
    private void toast(String msg) { new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(context, msg, Toast.LENGTH_LONG).show()); }
}
