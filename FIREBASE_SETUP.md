# Enabling Google Login & Cloud Progress Sync (Free Forever)

P'nina's Music Quest works **100% locally offline** out of the box using `localStorage`, and supports **Google Sign-In + real-time cross-device sync** via Firebase's free **Spark Plan** ($0/month — no credit card required).

## 5-Minute Setup

1. **Create a Firebase Project**
   - Go to [console.firebase.google.com](https://console.firebase.google.com/) and click **Add project** (e.g., `pnina-music-quest`).
   - Google Analytics is optional — you can toggle it off.

2. **Enable Google Sign-In**
   - In the left menu, open **Build → Authentication → Get started**.
   - Under **Sign-in method**, click **Google**, flip **Enable**, choose a support email, and click **Save**.
   - Under **Authentication → Settings → Authorized domains**, add your deployed domain (e.g., `yourusername.github.io`, `your-app.vercel.app`, or `your-app.pages.dev`). `localhost` is already authorized by default.

3. **Create a Private Firestore Database**
   - In the left menu, open **Build → Firestore Database → Create database** (Production mode, any nearby region).
   - Click the **Rules** tab and paste these private per-user rules so only the signed-in Google user can read/write their own progress:
     ```
     rules_version = '2';
     service cloud.firestore {
       match /databases/{database}/documents {
         match /users/{userId}/{document=**} {
           allow read, write: if request.auth != null && request.auth.uid == userId;
         }
       }
     }
     ```
   - Click **Publish**.

4. **Copy Your Web App Config**
   - Click the gear icon (**Project settings**) → scroll to **Your apps** → click the **`</>` (Web)** icon → register app (e.g. `Music Quest PWA`).
   - Copy the `firebaseConfig` object (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).

5. **Connect It to Music Quest**
   - **Recommended (for all family devices):** Paste those 6 values into `js/firebase-config.js` and deploy to GitHub Pages / Vercel / Cloudflare Pages.
   - **Quick test on one device:** Open **Parents (🔐) → Google Login & Cloud Sync**, paste the JSON config, and tap **Save & Connect**.

> **How Sync Works:** Progress always saves locally first (so airplane mode and spotty Wi-Fi never lose a single star!). When signed in with Google, completed pieces, clues, XP, badges, and Pip outfits automatically merge across phone, tablet, and laptop without overwriting offline progress.
