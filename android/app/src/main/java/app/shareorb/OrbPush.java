package app.shareorb;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import com.google.firebase.messaging.FirebaseMessaging;
import java.lang.ref.WeakReference;

@CapacitorPlugin(name="OrbPush",permissions={@Permission(alias="notifications",strings={"android.permission.POST_NOTIFICATIONS"})})
public class OrbPush extends Plugin {
    static WeakReference<OrbPush> active=new WeakReference<>(null);
    static final String channel="group_activity";
    static NotificationManager manager(Context c){
        NotificationManager m=c.getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26)m.createNotificationChannel(new NotificationChannel(channel,"Group activity",NotificationManager.IMPORTANCE_DEFAULT));
        return m;
    }
    @Override public void load(){active=new WeakReference<>(this); handleOnNewIntent(getActivity().getIntent());}
    @Override protected void handleOnNewIntent(Intent intent){
        String data=intent.getStringExtra("orbPush");
        if(data!=null)try{
            intent.removeExtra("orbPush");
            notifyListeners("tap",new JSObject(data),true);
        }catch(Exception ignored){}
    }
    @PluginMethod public void status(PluginCall call){
        NotificationManager m=manager(getContext());
        boolean enabled=m.areNotificationsEnabled() && (Build.VERSION.SDK_INT<26 || m.getNotificationChannel(channel).getImportance()!=0);
        boolean ask = Build.VERSION.SDK_INT >= 33
            && getPermissionState("notifications") == PermissionState.PROMPT
            && !getActivity().shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS");
        call.resolve(new JSObject().put("state",enabled?"Enabled":ask?"Not enabled":"Disabled"));
    }
    @PluginMethod public void request(PluginCall call){
        if(Build.VERSION.SDK_INT>=33)requestPermissionForAlias("notifications",call,"done");else status(call);
    }
    @PermissionCallback private void done(PluginCall call){status(call);}
    @PluginMethod public void token(PluginCall call){
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(t->call.resolve(new JSObject().put("token",t))).addOnFailureListener(e->call.reject("Token unavailable"));
    }
    @PluginMethod public void clear(PluginCall call){
        manager(getContext()).cancelAll();
        FirebaseMessaging.getInstance().deleteToken();
        call.resolve();
    }
    @PluginMethod public void settings(PluginCall call){
        try{getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName()));}
        catch(Exception e){getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getContext().getPackageName())));}
        call.resolve();
    }
    static void emit(String name,JSObject data){
        OrbPush p=active.get();
        if(p!=null)p.notifyListeners(name,data,true);
    }
}
