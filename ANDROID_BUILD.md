# Build the Android APK

This project is pre-configured with **Capacitor 8** and a **GitHub Actions** workflow so you can get an installable Android `.apk` without installing Android Studio.

## Option A: Build in the Cloud with GitHub Actions (Recommended, No Local Install)

1. Push this project to a GitHub repository.
2. Open your repository on GitHub and click the **Actions** tab.
3. Select the **Build Android APK** workflow (it runs automatically on push to `main`/`master`, or click **Run workflow**).
4. Once it finishes with a green checkmark, scroll to **Artifacts** and download **Student-Expense-App-debug-apk**.
5. Unzip it to get `app-debug.apk`, copy it to your Android phone, and open it to install (allow **Install unknown apps** if prompted).

## Option B: Build Locally (Optional)

Prerequisites: **Node.js 22+** and **Java (JDK 21)** + Android SDK (or **Android Studio**).

```bash
npm install
npm run cap:sync
cd android
./gradlew assembleDebug
```
On Windows PowerShell, use `.\gradlew.bat assembleDebug`.
The APK will be generated at `android/app/build/outputs/apk/debug/app-debug.apk`.
