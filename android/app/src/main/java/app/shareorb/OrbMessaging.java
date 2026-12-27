package app.shareorb;

import android.app.*;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.*;
import com.getcapacitor.JSObject;

public class OrbMessaging extends FirebaseMessagingService {
    @Override public void onNewToken(String token){OrbPush.emit("rotate",new JSObject());}
    @Override public void onMessageReceived(RemoteMessage message){
        JSObject data=new JSObject();
        message.getData().forEach((k,v)->data.put(k,v));
        String id=data.getString("notificationId");
        if(id==null)return;
        var prefs=getSharedPreferences("recent",0);
        String recent=prefs.getString("ids","");
        if(recent.contains(id))return;
        prefs.edit().putString("ids",id+","+recent.substring(0,Math.min(3700,recent.length()))).apply();
        Intent intent=new Intent(this,MainActivity.class).putExtra("orbPush",data.toString());
        PendingIntent tap=PendingIntent.getActivity(this,id.hashCode(),intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        var builder=new NotificationCompat.Builder(this,OrbPush.channel).setSmallIcon(R.drawable.ic_push)
            .setColor(0xff534AB7).setContentTitle("ShareOrb").setContentText("New activity");
        var generic=builder.build();
        OrbPush.manager(this).notify(id,0,builder.setPublicVersion(generic).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentTitle(data.getString("title")).setContentText(data.getString("body")).setAutoCancel(true)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.getString("body"))).setContentIntent(tap).build());
        OrbPush.emit("receive",data);
    }
}
