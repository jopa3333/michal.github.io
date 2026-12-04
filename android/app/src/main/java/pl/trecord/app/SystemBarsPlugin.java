package pl.trecord.app;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.provider.Settings;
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

  // Otwiera systemowy ekran ustawień powiadomień tej aplikacji — jedyna droga,
  // gdy Android na stałe odmówił zgody POST_NOTIFICATIONS.
  @PluginMethod()
  public void openNotificationSettings(final PluginCall call) {
    final android.app.Activity activity = getActivity();
    try {
      Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
        .putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
      activity.startActivity(intent);
      call.resolve();
    } catch (Exception e) {
      call.reject("cannot open settings", e);
    }
  }
}
