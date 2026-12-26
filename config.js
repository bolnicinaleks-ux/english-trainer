// Настройки подключения к Appwrite Cloud
// 1. Создайте проект в Appwrite Console (https://cloud.appwrite.io)
// 2. Скопируйте Endpoint и Project ID из Settings -> Project Settings
// 3. Добавьте домен GitHub Pages (например, username.github.io) и localhost в Platforms -> Web
window.APPWRITE_CONFIG = {
  endpoint: "https://fra.cloud.appwrite.io/v1",
  projectId: "english-trainer",
  databaseId: "exam_trainer",
  progressTableId: "user_progress",
  aiFunctionId: "ai-tutor"
};
