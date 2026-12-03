package pl.trecord.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void load() {
    registerPlugin(SystemBarsPlugin.class);
    super.load();
  }
}
