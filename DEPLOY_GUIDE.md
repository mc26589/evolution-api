# מדריך התקנה: שרת Evolution API בחינם (Google Cloud + Supabase)

הנה השלבים כדי להרים את המערכת לאוויר בחינם לתמיד.

## חלק 1: הגדרת בסיס הנתונים (Supabase) ✅ בוצע!
יצרתי עבורך את הפרוייקט ב-Supabase. הוא נקרא `evolution-api-db`.
1.  כנס ללוח הבקרה של Supabase.
2.  בחר בפרוייקט החדש **evolution-api-db**.
3.  לך להגדרות (Settings סמל גלגל שיניים) -> **Database**.
4.  לחץ על **Reset Database Password** ותן סיסמה חזקה. **תשמור את הסיסמה הזאת בצד!** אנחנו נצטרך אותה.

## חלק 2: פתיחת שרת ב-Google Cloud (GCP)
1.  כנס לאתר [Google Cloud Free Tier](https://cloud.google.com/free).
2.  לחץ על **Get Started for Free** והירשם (צריך כרטיס אשראי לאימות, אבל לא תחויב אם תעקוב אחרי ההוראות).
3.  אחרי ההרשמה, לך ל-**Compute Engine** -> **VM Instances**.
4.  לחץ **Create Instance**.
5.  **הגדרות קריטיות (כדי שזה יהיה בחינם):**
    *   **Name:** `evolution-api` (או מה שבא לך)
    *   **Region:** `us-central1`, `us-west1` או `us-east1` (רק אלו בחינם).
    *   **Machine type:** `e2-micro` (חפש תווית "Free tier eligible" לפעמים זה f1-micro, תלוי באזור, e2-micro זה הסטנדרט החדש).
    *   **Boot Disk:** לחץ Change -> בחר **Ubuntu** -> גרסה **Ubuntu 22.04 LTS** -> גודל דיסק **30GB** (עד 30GB זה חינם).
    *   **Firewall:** סמן V ב-`Allow HTTP traffic` ו-`Allow HTTPS traffic`.
6.  לחץ **Create**.

## חלק 3: התקנת המערכת
1.  אחרי שהשרת נוצר, תראה אותו ברשימה. לחץ על כפתור **SSH** בשורה שלו. ייפתח לך חלון שחור (טרמינל).
2.  העתק את הפקודה הבאה והדבק אותה בחלון השחור (היא מתקינה את Docker ומכינה הכל):

```bash
# התקנת Docker וכל המסביב
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo \
  "deb [arch=\"$(dpkg --print-architecture)\" signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  \"$(. /etc/os-release && echo \"$VERSION_CODENAME\")\" stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# יצירת קובץ ההגדרות (תדביק את הפקודה הזו ואז נכניס את התוכן)
cat <<EOF > .env
# --- הדבק כאן את תוכן קובץ .env שלך ---
# --- (אני אכין לך את התוכן המדויק בהודעה הבאה) ---
EOF

# הפעלת המערכת
docker run -d \
  --name evolution-api \
  --restart always \
  -p 80:8080 \
  --env-file .env \
  evoapicloud/evolution-api:latest
```

**אל תריץ את זה עדיין!** אנחנו צריכים להכין את קובץ ה-`.env` שלך עם הסיסמה של Supabase והמפתחות של Gemini.
