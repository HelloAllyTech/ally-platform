# TEXTS-PL1: new builder text for the parts layout (Stop 2)

> Every new or changed line a builder can see from PL1, in English, Hindi and Hinglish. **Waiting for Shehbaz.**
> `{…}` is filled in by code. Part names, "{n} left to do", "Next: …", "Try it", "Back to Copilot" and the section screens' own labels are already approved and reused as they are; this file lists only what is new or changed.
> MESH4's AI and cost texts (TEXTS-MESH4.md) are not repeated here.

## P-L. The part list

| Id | English | Hindi | Hinglish |
|---|---|---|---|
| P-L1 | Parts | हिस्से | Parts |
| P-L2 | Done | पूरा हुआ | Ho gaya |
| P-L3 | Needs something | कुछ बाकी है | Kuch baaki hai |
| P-L4 | Set by its safety pack | इसके सुरक्षा पैक से तय | Iske safety pack se tay |
| P-L5 | Lists ({n}) | सूचियाँ ({n}) | Lists ({n}) |
| P-L6 | Sessions ({n}) | सेशन ({n}) | Sessions ({n}) |
| P-L7 | All done. Try it with Preview. | सब पूरा हो गया। Preview में आज़माएँ। | Sab ho gaya. Preview mein try karein. |
| P-L8 | Show the parts *(phone: the header count's button label for screen readers)* | हिस्से दिखाएँ | Parts dikhayein |
| P-L9 | Settings *(the bot-wide button under the parts; its ✓ / ! is the name and Turn it on)* | सेटिंग | Settings |
| P-L10 | Preview *(the button under Settings; its ✓ / ! is Try it)* | प्रीव्यू | Preview |

## P-O. The open part

| Id | English | Hindi | Hinglish |
|---|---|---|---|
| P-O1 | One of {n} lists | {n} सूचियों में से एक | {n} lists mein se ek |
| P-O2 | AI and cost for this part | इस हिस्से के लिए AI और खर्च | Is part ke liye AI aur kharch |
| P-O3 | Safety checks always run directly, with the model Ally has tested. You can't change it here. | सुरक्षा जाँच हमेशा सीधे उसी मॉडल से चलती है जिसे Ally ने परखा है। इसे यहाँ नहीं बदल सकते। | Safety checks hamesha seedhe usi model se chalte hain jise Ally ne test kiya hai. Ise yahan nahi badal sakte. |

## P-C. The docked Copilot

| Id | English | Hindi | Hinglish |
|---|---|---|---|
| P-C1 | Working on: {part} | अभी इस पर: {part} | Abhi is par: {part} |
| P-C2 | Open in {part} *(the link on every saved card)* | {part} में खोलें | {part} mein kholein |
| P-C3 | I can explain what the safety pack does. I can't change safety settings for you. | मैं बता सकता हूँ कि सुरक्षा पैक क्या करता है। सुरक्षा की सेटिंग मैं आपके लिए नहीं बदल सकता। | Main bata sakta hoon ki safety pack kya karta hai. Safety settings main aapke liye nahi badal sakta. |

## P-S. Settings (bot-wide only)

| Id | English | Hindi | Hinglish |
|---|---|---|---|
| P-S1 | Settings for the whole bot | पूरे बॉट की सेटिंग | Poore bot ki settings |
| P-S2 | Each part's own AI and cost is now in that part. | हर हिस्से का अपना AI और खर्च अब उसी हिस्से में है। | Har part ka apna AI aur kharch ab usi part mein hai. |
| P-S3 | Back to the parts | हिस्सों पर वापस | Parts par wapas |

## Removed

- "Show settings" (the swap of the Copilot column) goes. "Settings" opens the bot-wide view (P-S1).
- The checklist rail's own heading goes; its items are the part list's ✓ / ! marks.
