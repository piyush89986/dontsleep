# PulseKeep ⚡ - Render Keep-Alive Monitor

PulseKeep ek lightweight backend utility server hai jo aapke Render.com ke free-tier backends (ya kisi bhi web apps) ko har 30 seconds me automatically ping karke unhe active rakhta hai. Isse aapke backends sleep mode me nahi jayenge aur cold-starts ki problem solve ho jayegi!

Isme ek **gorgeous real-time status dashboard** bhi hai jise open karke aap sabhi monitored servers ki live latency, success rates, aur real-time terminal logs check kar sakte hain.

---

## 🛠️ Local Installation & Run

1. **Clone or Open project folder** inside your terminal.
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Environment Setup:**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Modify `.env` file with your target URLs:
   ```env
   PORT=3000
   TARGET_URLS=https://your-backend-1.onrender.com,https://your-backend-2.onrender.com/health
   PING_INTERVAL=30000
   ```
4. **Run in development mode:**
   ```bash
   npm run dev
   ```
5. Open your browser and go to [http://localhost:3000](http://localhost:3000) to view the live dashboard.

---

## 🚀 Render.com Par Kaise Deploy Karein?

1. Apne code ko GitHub par upload karein.
2. **Render Dashboard** (`dashboard.render.com`) par jayein aur **New +** -> **Web Service** select karein.
3. Apne GitHub repository ko connect karein.
4. Settings enter karein:
   - **Name:** `pulsekeep` (ya kuch bhi)
   - **Language:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
5. **Environment Variables** block me click karein aur add karein:
   - `TARGET_URLS` = `your-backend-urls-separated-by-comma` (e.g. `https://my-backend.onrender.com`)
   - `PING_INTERVAL` = `30000`
6. Click **Deploy Web Service**.

---

## ⚠️ Render Free-Tier Limit Bypass Kaise Karein? (MOST IMPORTANT)

Render ka Free Web Service rule hai ki agar **15 minutes** tak koi web request nahi aayegi, toh aapka app **sleep (hibernate)** mode me chala jayega.

Chunki **PulseKeep** khud ek Render Free Web Service hai, toh yeh bhi 15 min me so jayega. Isko **permanent awake** rakhne ke liye hum ek free external cron service use karenge:

1. **[cron-job.org](https://cron-job.org/)** website par jayein (Yeh 100% free hai).
2. Ek free account banayein aur log in karein.
3. Dashboard par **Create Cronjob** button par click karein.
4. Form fill karein:
   - **Title:** `Keep PulseKeep Awake`
   - **Address (URL):** Aapke PulseKeep server ka Render URL (e.g., `https://pulsekeep.onrender.com`)
   - **Schedule:** Select **"Every 10 minutes"** ya **"Every 12 minutes"** (15 mins se kam hona chahiye).
5. **Create** par click karein.

🎉 **Bas ho gaya!** Ab cron-job.org har 10 minutes me aapke PulseKeep server ko ping karke awake rakhega, aur PulseKeep har 30 seconds me aapke main backend URLs ko hit karke unhe live rakhega. Aapka main backend server hamesha fast respond karega!
