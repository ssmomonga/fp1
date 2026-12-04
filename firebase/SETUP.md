# PWA版の公開と同期の設定手順

## 1. GitHub Pages を有効にする（1回だけ）
1. https://github.com/ssmomonga/fp1/settings/pages を開く
2. 「Build and deployment」の「Source」を **GitHub Actions** にする
3. 「Actions」タブで「Deploy app to GitHub Pages」が成功すると、https://ssmomonga.github.io/fp1/ で開ける
   （成功していなければ、そのワークフローを開いて「Run workflow」で再実行する）

## 2. Firebase を設定する（端末間の同期を使う場合）
1. https://console.firebase.google.com/ で「プロジェクトを作成」（名前は例: fp1-drill。Google アナリティクスは不要）
2. 「構築」→「Authentication」→「始める」→「ログイン方法」で **Google** を有効にする
3. 「Authentication」→「設定」→「承認済みドメイン」に **ssmomonga.github.io** を追加する
4. 「構築」→「Firestore Database」→「データベースを作成」（ロケーションは asia-northeast1 など。本番環境モードで開始）
5. 「Firestore Database」→「ルール」に、このフォルダの `firestore.rules` の内容を貼り付けて「公開」
6. 「プロジェクトの設定」（歯車）→「マイアプリ」でウェブアプリ（</>）を登録し、表示される `firebaseConfig` の
   `apiKey`・`authDomain`・`projectId`・`appId` の4つを Claude に伝える
   （これらは公開されても問題ない識別子。データはルールで本人だけが読み書きできるように守られる）

Claude が `app/firebase-config.js` に設定を書き込んで公開すると、PWA版で「Google でログイン」が使えるようになる。

## 3. claude.ai 版の履歴を移す
1. claude.ai 版の「成績」タブ →「書き出す」（内容がコピーされる）
2. PWA版にログインし、「成績」タブの「取り込む内容」に貼り付けて「取り込む」
