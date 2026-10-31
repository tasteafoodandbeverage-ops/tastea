// firebase-messaging-sw.js
importScripts(
  "https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js",
);

firebase.initializeApp({
  apiKey: "AIzaSyCggBRdVQqEsVX6pOnackOcCLr5RMXmebc",
  authDomain: "tastea-food-and-beverage.firebaseapp.com",
  projectId: "tastea-food-and-beverage",
  storageBucket: "tastea-food-and-beverage.appspot.com",
  messagingSenderId: "669318528715",
  appId: "1:669318528715:web:421955e4a2cdff00de654e",
});

const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: "/icon.png", // Path to your logo/icon
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
