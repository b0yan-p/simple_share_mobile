package app.shareorb;

import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.material.snackbar.Snackbar;

@CapacitorPlugin(name = "ExitSnackbar")
public class ExitSnackbar extends Plugin {
    private Snackbar current;

    @PluginMethod
    public void show(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            View content = getActivity().findViewById(android.R.id.content);
            int duration = call.getInt("duration", Snackbar.LENGTH_SHORT);
            Snackbar next = Snackbar.make(content, R.string.press_back_again_to_exit, duration);
            next.addCallback(new Snackbar.Callback() {
                @Override
                public void onDismissed(Snackbar snackbar, int event) {
                    if (current == snackbar) current = null;
                }
            });
            current = next;
            next.show();
            call.resolve();
        });
    }

    @PluginMethod
    public void dismiss(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (current != null) current.dismiss();
            call.resolve();
        });
    }
}
