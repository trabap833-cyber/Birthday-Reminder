# Birthday Reminder — Setup, PWA & Android Native Alarm Guide
**Developed by Abdullah Cheema**

## 1. Architecture Overview
- **Web App / Installable PWA**: React + TypeScript + Vite + Tailwind CSS + `vite-plugin-pwa` (Workbox offline asset caching + Web App Manifest).
- **Authentication & Cloud Sync (Free Spark Plan)**: Firebase Authentication (Email/Password, Create Account, Forgot Password, Google Sign-In) and Cloud Firestore with owner-isolated security rules (`firestore.rules`).
- **Private Local Media Storage (No Paid Storage Required)**: Profile photos and per-person custom ringtone files (`MP3`, `WAV`, `M4A`, `OGG`, `AAC`) are stored locally on the user's device in **IndexedDB** (`src/lib/indexedDbMedia.ts`). Locally stored photos and audio files do **not** automatically sync across devices—use the **ZIP Backup & Restore** tool in Settings to transfer everything between devices.

---

## 2. PWA vs. Android Native Companion Capabilities
| Feature | Installed PWA (Browser) | Android Capacitor Native Build |
| :--- | :---: | :---: |
| Offline UI, Calendar, Profiles, Photos & Ringtones | Yes | Yes |
| Per-Person Custom Ringtone Playback & Preview | Yes | Yes |
| ZIP Backup & Restore (Data + Photos + Audio) | Yes | Yes |
| Reminders while App is Open / Active | Yes | Yes |
| **Exact Alarms with Screen OFF, Internet OFF & App Killed** | Limited by OS | **Yes (`AlarmManager.setExactAndAllowWhileIdle`)** |
| **Restore Alarms Automatically After Phone Reboot** | No | **Yes (`BootCompletedReceiver`)** |
| **Full-Screen Lockscreen Alarm Activity + Snooze/Stop** | No | **Yes (`AlarmActivity` + `AlarmRingtoneService`)** |

---

## 3. Firebase Authentication Setup (Email/Password + Google)
1. Provisioned Firebase project configuration is stored in `firebase-applet-config.json`.
2. Google Sign-In works immediately.
3. To enable Email/Password login, Create Account, and Forgot Password:
   - Open the **Firebase Console** -> **Authentication** -> **Sign-in method**.
   - Enable **Email/Password** and click **Save**.
4. Deploy Firestore rules using `firebase deploy --only firestore:rules` (already deployed via AI Studio).

---

## 4. Building the Android Native Companion App (Capacitor + Kotlin)
To build the Android APK with exact offline background alarms:
```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
```
Then copy the native Kotlin sources from `android-native/`:
1. Copy `android-native/java/com/abdullahcheema/birthdayreminder/*.kt` into `android/app/src/main/java/com/abdullahcheema/birthdayreminder/`.
2. Merge permissions, `<activity android:name=".AlarmActivity" .../>`, `<receiver .../>`, and `<service .../>` from `android-native/AndroidManifest.xml` into `android/app/src/main/AndroidManifest.xml`.
3. Register `BirthdayAlarmPlugin` inside `MainActivity.java` / `MainActivity.kt` (`registerPlugin(BirthdayAlarmPlugin::class.java)`).
4. Sync and open Android Studio:
   ```bash
   npx cap sync android
   npx cap open android
   ```
5. On Android 12+ devices, grant **Alarms & reminders** (`SCHEDULE_EXACT_ALARM`), **Notifications**, and disable **Battery Optimization** from the Settings screen inside the app for maximum reliability when the screen is off.
