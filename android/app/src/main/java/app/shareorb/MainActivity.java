package app.shareorb;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state){
        registerPlugin(OrbPush.class);
        registerPlugin(ExitSnackbar.class);
        super.onCreate(state);
    }
}
