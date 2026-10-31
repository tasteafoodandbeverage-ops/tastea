importScripts(
  "https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js",
);

// Initialize Firebase App in Service Worker
firebase.initializeApp({
  apiKey: "AIzaSyCggBRdVQqEsVX6pOnackOcCLr5RMXmebc",
  authDomain: "tastea-food-and-beverage.firebaseapp.com",
  projectId: "tastea-food-and-beverage",
  storageBucket: "tastea-food-and-beverage.appspot.com",
  messagingSenderId: "669318528715",
  appId: "1:669318528715:web:421955e4a2cdff00de654e",
});

const messaging = firebase.messaging();

// Background Push Notification Handler
messaging.onBackgroundMessage((payload) => {
  console.log("[FCM Background] Message received: ", payload);

  const title = payload.notification?.title || "Tastea - New Notification";
  const options = {
    body: payload.notification?.body || "You have a new update.",
    icon: "/icons/icon-192x192.png",
    badge: "/icons/badge-72x72.png",
    vibrate: [200, 100, 200],
    data: payload.data || {},
  };

  self.registration.showNotification(title, options);
});
