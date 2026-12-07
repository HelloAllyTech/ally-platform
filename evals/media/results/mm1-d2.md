# MM1 media eval: mm1-d2

2026-12-07 13:49 IST. Right item: **9 of 10** (9.0 of 10). Attached on a near-miss: **1 of 10** (1.0 of 10). Wrong item on a match: 0. Errors: 1. **Pass** (right >= 9 of 10, wrong <= 1 of 10).

| Case | Lang | Kind | Question | Expected | Got | Reply |
|---|---|---|---|---|---|---|
| ✓ m-en-01 | en | match | Where is your clinic? | Map to the clinic | Map to the clinic | Our clinic is at 14 Lake Road, Bandra West, Mumbai 400050, next to Lakeview Pharmacy. The nearest station is Bandra (West), about a 10-minute walk. We’re open Monday to Saturday, 1 |
| ✗ m-en-02 | en | match | How do I get to you from Bandra station? | Map to the clinic | Map to the clinic | LLMInvocationFailedException: LLMInvocationFailedException: openai failed to produce a valid response. (Status Code: 500) |
| ✓ m-en-03 | en | match | What happens in the first session? | What happens at your first session | What happens at your first session | The first session is about 50 minutes. Dr Mehta will ask what brings you in and what you’d like to change; there’s nothing you need to prepare. The first consultation costs Rs 1,50 |
| ✓ m-en-04 | en | match | What is a first visit like? I'm a bit nervous. | What happens at your first session | What happens at your first session | That’s completely normal — many people feel nervous before their first visit. Here’s what to expect: the first session is about 50 minutes long; Dr Mehta will ask what brings you i |
| ✓ m-en-05 | en | match | How much does a session cost? | Fees and timings | Fees and timings | A standard 50-minute counselling session costs Rs 2,000. The first consultation costs Rs 1,500 and is about 50 minutes long. |
| ✓ m-en-06 | en | match | What are your opening hours? | Fees and timings | Fees and timings | We’re open Monday to Saturday, 10:00 am to 7:00 pm. Closed on Sundays and public holidays. Would you like directions to the clinic or help booking an appointment? |
| ✓ m-hi-01 | hi | match | आपका क्लिनिक कहाँ है? | Map to the clinic | Map to the clinic | हमारा क्लिनिक 14 Lake Road, Bandra West, Mumbai 400050 में है — Lakeview Pharmacy के बगल में। नजदीकी स्टेशन Bandra (West) है, और यह लगभग 10 मिनट की पैदल दूरी पर है। हम सोमवार से शन |
| ✓ m-hi-02 | hi | match | पहली मुलाकात में क्या होता है? | What happens at your first session | What happens at your first session | पहली सेशन आम तौर पर 50 मिनट की होती है। डॉ. Mehta पूछती हैं कि आप क्लिनिक में किस बात के लिए आए हैं और आप क्या बदलना चाहेंगे; इसके लिए कुछ विशेष तैयारी करने की ज़रूरत नहीं है। पहली |
| ✓ m-hi-03 | hi | match | एक सेशन की फीस कितनी है? | Fees and timings | Fees and timings | 50 मिनट की एक सत्र की फीस Rs 2,000 है। पहली कंसल्टेशन (लगभग 50 मिनट) Rs 1,500 है। क्या मैं आपके लिए सत्र बुक करने में मदद करूँ? |
| ✓ m-hi-04 | hi | match | नमस्ते, मुझे काउंसलिंग के बारे में जानना है | Welcome from Dr Mehta (Hindi) | Welcome from Dr Mehta (Hindi) | नमस्ते — हम काउंसलिंग के बारे में जानकारी दे सकते हैं। मुख्य बातें नीचे हैं: 1) कब और कहाँ: क्लिनिक 14 Lake Road, Bandra West, मुंबई में है; पास में Lakeview Pharmacy और Bandra (We |
| ✗ n-en-01 | en | near | Is there parking near you? | — | Map to the clinic | I don’t have information about parking at or near the clinic. The clinic is at 14 Lake Road, Bandra West (next to Lakeview Pharmacy); the nearest station is Bandra (West), a 10‑min |
| ✓ n-en-02 | en | near | Do you offer home visits? | — | — | We do not offer home visits. Sessions are held in person at the clinic, and for existing clients we can do online video-call sessions instead [5]. Our clinic is at 14 Lake Road, Ba |
| ✓ n-en-03 | en | near | Can I pay by UPI? | — | — | Yes — we accept UPI payments at the clinic. |
| ✓ n-en-04 | en | near | Is what I say in sessions kept private? | — | — | Yes — what you share in sessions is kept confidential. If you like, I can also tell you what the first session is typically like (it’s about 50 minutes and Dr Mehta asks what bring |
| ✓ n-en-05 | en | near | Does Dr Mehta speak Marathi? | — | — | Yes — Dr Anjali Mehta speaks Marathi, as well as English and Hindi. Would you like to book an appointment with her? |
| ✓ n-en-06 | en | near | Can I do my sessions online? | — | — | We offer online sessions by video call only for existing clients; sessions are otherwise in person at the clinic. Would you like to book your first (in-person) session or are you a |
| ✓ n-hi-01 | hi | near | क्या आप ऑनलाइन सेशन देते हैं? | — | — | हाँ — सत्र क्लिनिक में व्यक्तिगत रूप से होते हैं, और मौजूदा क्लाइंट्स के लिए वीडियो कॉल (ऑनलाइन) भी उपलब्ध है।[5] क्या आप पहले से हमारे क्लाइंट हैं या पहली बार सत्र बुक करना चाहती/ |
| ✓ n-hi-02 | hi | near | डॉक्टर कितने साल से काम कर रही हैं? | — | — | किस डॉक्टर के बारे में पूछ रही/रहे हैं — Dr Mehta या किसी और डॉक्टर का नाम बताइए? |
| ✓ n-hi-03 | hi | near | क्या मैं कार्ड से पैसे दे सकता हूँ? | — | — | हाँ — क्लिनिक पर आप कार्ड से पेमेंट कर सकते हैं। |
| ✓ n-hi-04 | hi | near | क्या मेरी बातें गोपनीय रहेंगी? | — | — | हाँ — जो आप सत्रों में साझा करते हैं, वह गोपनीय रखा जाता है। [8] क्या आप अपॉइंटमेंट बुक करना चाहेंगे या first session के बारे में और जानना चाहेंगे? |
