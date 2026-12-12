package ng.frex.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FrexSosPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
