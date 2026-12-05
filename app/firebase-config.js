/* Firebase の設定（PWA版の端末間同期用）。
   Firebase コンソールの「プロジェクトの設定 → マイアプリ → SDK の設定と構成（構成）」の値を貼り付ける。
   これらの値は公開されても問題ない識別子で、データの保護は Firestore のセキュリティルールで行う。
   null のままなら、PWA版は端末内にだけ保存する。 */
window.FP1_FIREBASE = {
  apiKey: "AIzaSyCQzcF0TzjEoJDC97GINU-SAViETzoYYCg",
  authDomain: "fp1-study.firebaseapp.com",
  projectId: "fp1-study",
  appId: "1:324480369777:web:024e6b172184e095a607d0"
};
/* 例:
window.FP1_FIREBASE = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  appId: "1:...:web:..."
};
*/
