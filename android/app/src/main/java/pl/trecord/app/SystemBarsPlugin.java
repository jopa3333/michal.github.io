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

  // Powiadomienie timera treningowego z tzw. full-screen intent: gdy ekran
  // jest zablokony/zgaszony, Android wybudza ekran i otwiera apkę (jak budzik);
  // gdy ekran jest włączony, pokazuje się zwykły baner heads-up.
  @PluginMethod()
  public void showTimerAlert(final PluginCall call) {
    final String title = call.getString("title", "");
    final String body = call.getString("body", "");
    final android.content.Context context = getContext();
    try {
      android.app.NotificationManager nm =
        (android.app.NotificationManager) context.getSystemService(android.content.Context.NOTIFICATION_SERVICE);
      android.app.NotificationChannel channel = nm.getNotificationChannel("timer_hi");
      if (channel == null) {
        channel = new android.app.NotificationChannel(
          "timer_hi", "Timer treningowy", android.app.NotificationManager.IMPORTANCE_HIGH);
        channel.enableVibration(true);
        nm.createNotificationChannel(channel);
      }
      if (Build.VERSION.SDK_INT >= 33
        && context.checkSelfPermission("android.permission.POST_NOTIFICATIONS")
          != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        call.reject("no notification permission");
        return;
      }
      Intent launch = new Intent(context, MainActivity.class);
      launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
      android.app.PendingIntent pi = android.app.PendingIntent.getActivity(
        context, 0, launch,
        android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
      android.app.Notification n = new android.app.Notification.Builder(context, "timer_hi")
        .setSmallIcon(context.getApplicationInfo().icon)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(new android.app.Notification.BigTextStyle().bigText(body))
        .setCategory(android.app.Notification.CATEGORY_ALARM)
        .setPriority(android.app.Notification.PRIORITY_MAX)
        .setContentIntent(pi)
        .setFullScreenIntent(pi, true)
        .setAutoCancel(true)
        .build();
      nm.notify(1, n);
      call.resolve();
    } catch (Exception e) {
      call.reject("showTimerAlert failed", e);
    }
  }
}
