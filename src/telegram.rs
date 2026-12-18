//! Optional Telegram bot. Set TELEGRAM_BOT_TOKEN in the host's environment
//! (never in the repository). The server then:
//! - puts a "Играть" button in the bot's menu that opens the game,
//! - answers /start with a launch button (t.me/<bot>?start=f-room_size opens a friends room),
//! - receives updates by webhook, so a sleeping free server wakes up on /start.
use axum::{extract::State, http::HeaderMap, Json};
use serde_json::{json, Value};
use std::sync::{Arc, OnceLock};

pub struct Bot {
    token: String,
    url: String,
    secret: String,
    pub username: OnceLock<String>,
    http: reqwest::Client,
}

pub type Shared = Option<Arc<Bot>>;

impl Bot {
    pub fn from_env() -> Shared {
        let token = std::env::var("TELEGRAM_BOT_TOKEN").ok().filter(|t| t.contains(':'))?;
        let url = std::env::var("PUBLIC_URL").or_else(|_| std::env::var("RENDER_EXTERNAL_URL")).ok()?;
        let url = url.trim_end_matches('/').to_owned();
        let secret: String = token.bytes().fold(0xcbf29ce484222325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3))
            .to_string();
        Some(Arc::new(Bot { token, url, secret, username: OnceLock::new(), http: reqwest::Client::new() }))
    }

    async fn call(&self, method: &str, body: Value) -> Option<Value> {
        let res = self.http.post(format!("https://api.telegram.org/bot{}/{method}", self.token))
            .json(&body).send().await.ok()?;
        let value: Value = res.json().await.ok()?;
        if value["ok"].as_bool() != Some(true) {
            eprintln!("telegram {method}: {}", value["description"]);
        }
        value.get("result").cloned()
    }

    pub async fn setup(self: Arc<Self>) {
        if let Some(me) = self.call("getMe", json!({})).await {
            if let Some(name) = me["username"].as_str() { let _ = self.username.set(name.to_owned()); }
        }
        self.call("setChatMenuButton", json!({"menu_button":
            {"type":"web_app","text":"Играть","web_app":{"url":self.url}}})).await;
        self.call("setMyCommands", json!({"commands":[{"command":"start","description":"Играть в LAST ONE"}]})).await;
        self.call("setMyDescription", json!({"description":
            "LAST ONE — арена из трёх рушащихся этажей. Нажми «Играть», зови друзей и будь последним на ногах!"})).await;
        self.call("setWebhook", json!({"url":format!("{}/telegram/hook",self.url),
            "secret_token":self.secret,"allowed_updates":["message"]})).await;
        println!("Telegram bot ready: @{}", self.username.get().map_or("?", |s| s));
    }

    async fn on_message(&self, message: &Value) {
        let Some(chat) = message["chat"]["id"].as_i64() else { return };
        let text = message["text"].as_str().unwrap_or("");
        if !text.starts_with("/start") && !text.starts_with("/play") { return; }
        // Deep link payload: f-room_size_race → open that friends room.
        let payload = text.split_whitespace().nth(1).unwrap_or("");
        let mut parts = payload.split('_');
        let room = parts.next().filter(|r| r.starts_with("f-") && r.len() <= 24
            && r.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'));
        let size = parts.next().filter(|s| matches!(*s, "4" | "8" | "20")).unwrap_or("8");
        let race = parts.next() == Some("race");
        let (url, label, caption) = match room {
            Some(room) => (format!("{}/?room={room}&size={size}&mode={}", self.url, if race {"race"} else {"survive"}),
                "▶ Войти в комнату", "Тебя позвали в комнату LAST ONE! Жми кнопку, хост начнёт матч."),
            None => (self.url.clone(), "▶ Играть",
                "🔥 LAST ONE — арена из трёх рушащихся этажей.\nЖми «Играть». Чтобы позвать друзей, в игре нажми «Друзья» → «Позвать друзей»."),
        };
        self.call("sendMessage", json!({"chat_id":chat,"text":caption,
            "reply_markup":{"inline_keyboard":[[{"text":label,"web_app":{"url":url}}]]}})).await;
    }
}

pub async fn hook(State(bot): State<Shared>, headers: HeaderMap, Json(update): Json<Value>) -> &'static str {
    let Some(bot) = bot else { return "off" };
    if headers.get("x-telegram-bot-api-secret-token").and_then(|v| v.to_str().ok()) != Some(bot.secret.as_str()) {
        return "denied";
    }
    if let Some(message) = update.get("message") { bot.on_message(message).await; }
    "ok"
}

/// Lets the page build t.me invite links that open the game inside Telegram.
pub async fn info(State(bot): State<Shared>) -> Json<Value> {
    Json(json!({"bot": bot.as_ref().and_then(|b| b.username.get().cloned())}))
}
