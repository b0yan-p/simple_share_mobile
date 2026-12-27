import UIKit
import Capacitor
import FirebaseCore

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application( _ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? ) -> Bool {
        // Override point for customization after application launch.
        FirebaseApp.configure()
        UNUserNotificationCenter.current().delegate = OrbPush.shared
        Messaging.messaging().delegate = OrbPush.shared
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Messaging.messaging().apnsToken = deviceToken
        OrbPush.shared.notifyListeners("rotate", data: [:])
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

import FirebaseMessaging
import UserNotifications

class OrbController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(OrbPush.shared)
        UNUserNotificationCenter.current().delegate = OrbPush.shared
    }
}

@objc(OrbPush)
class OrbPush: CAPPlugin, CAPBridgedPlugin, MessagingDelegate, UNUserNotificationCenterDelegate {
    static let shared = OrbPush()
    let identifier = "OrbPush"
    let jsName = "OrbPush"
    let pluginMethods = ["status","request","settings","token","clear"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    @objc func status(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let visible = [s.alertSetting,s.lockScreenSetting,s.notificationCenterSetting].contains(.enabled)
            call.resolve(["state": s.authorizationStatus == .notDetermined ? "Not enabled" :
                (visible && s.authorizationStatus == .authorized ? "Enabled" : "Disabled")])
        }
    }
    @objc func request(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert,.sound]) { _,_ in self.status(call) }
    }
    @objc func settings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var link = UIApplication.openSettingsURLString
            if #available(iOS 15.4, *) { link = UIApplication.openNotificationSettingsURLString }
            UIApplication.shared.open(URL(string: link)!)
            call.resolve()
        }
    }
    @objc func clear(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        Messaging.messaging().deleteToken { _ in call.resolve() }
    }
    @objc func token(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard Messaging.messaging().apnsToken != nil else {
                UIApplication.shared.registerForRemoteNotifications()
                call.reject("Waiting for APNs")
                return
            }
            Messaging.messaging().token { value,_ in
                if let value { call.resolve(["token":value]) } else { call.reject("Token unavailable") }
            }
        }
    }
    func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
        if fcmToken != nil { notifyListeners("rotate", data: [:]) }
    }
    func send(_ event:String,_ note:UNNotification) {
        let data = note.request.content.userInfo as? [String:Any] ?? [:]
        notifyListeners(event, data:data, retainUntilConsumed:true)
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions)->Void) {
        send("receive",notification)
        completionHandler([.banner,.list,.sound])
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping ()->Void) {
        send("tap",response.notification)
        completionHandler()
    }
}
