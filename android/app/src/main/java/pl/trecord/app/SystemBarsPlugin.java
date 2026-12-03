package pl.trecord.app;

import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemBars")
public class SystemBarsPlugin extends Plugin {
  @PluginMethod()
  public void setColors(final PluginCall call) {
    final String color = call.getString("color", "#000000");
    final int parsed;
    try {
      parsed = Color.parseColor(color);
    } catch (Exception e) {
      call.reject("invalid color");
      return;
    }
    final Window window = getActivity().getWindow();
    getActivity().runOnUiThread(new Runnable() {
      @Override
      public void run() {
        if (Build.VERSION.SDK_INT >= 21) {
          window.setStatusBarColor(parsed);
          window.setNavigationBarColor(parsed);
        }
      }
    });
    JSObject ret = new JSObject();
    ret.put("color", color);
    call.resolve(ret);
  }
}
