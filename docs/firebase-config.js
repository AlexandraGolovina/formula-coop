// Вставь сюда свой объект firebaseConfig из консоли Firebase
const firebaseConfig = {
  apiKey: "AIzaSyCHSkNuxJZUc7J6NG8VjjZzOWSxXGcZuhI",
  authDomain: "formula-coop.firebaseapp.com",
  databaseURL: "https://formula-coop-default-rtdb.firebaseio.com",
  projectId: "formula-coop",
  storageBucket: "formula-coop.firebasestorage.app",
  messagingSenderId: "1035331995294",
  appId: "1:1035331995294:web:4ac36a9600c3e489d29d8f",
  measurementId: "G-GQ2NSYK7PK"
};

// Инициализация (compat версия для простоты)
firebase.initializeApp(firebaseConfig);
const db = firebase.database();