# Translations to review (not from the RN app)

These hi/kn/mr/ta strings were written for the Flutter app's own keys, which the React Native app doesn't have, so there was no RN translation to copy. A native speaker should review them. Every other translation in `assets/locales/` was copied from RN's `src/localization/locales/`.

The wording follows the terms the same file already uses: सत्र / ಸೆಷನ್ / सत्र / அமர்வு for session, समीक्षा / ವಿಮರ್ಶೆ / पुनरावलोकन / மதிப்பாய்வு for review, and the `… लोड करने में विफल` style for load errors. Placeholders (`{{name}}`) are unchanged.

## Shown in the app (24)

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `auth.login.apple.button` | Continue with Apple | Apple के साथ जारी रखें | Apple ನೊಂದಿಗೆ ಮುಂದುವರಿಯಿರಿ | Apple सह सुरू ठेवा | Apple மூலம் தொடரவும் |
| `auth.login.apple.error` | Failed to sign in with Apple | Apple के साथ साइन इन करने में विफल | Apple ನೊಂದಿಗೆ ಸೈನ್ ಇನ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | Apple सह साइन इन करण्यात अयशस्वी | Apple மூலம் உள்நுழைய முடியவில்லை |
| `courses.video.loadFailed` | Couldn't load this video. | यह वीडियो लोड नहीं हो सका। | ಈ ವೀಡಿಯೋವನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. | हा व्हिडिओ लोड करता आला नाही. | இந்த வீடியோவை ஏற்ற முடியவில்லை. |
| `courses.video.interjection.submitError` | Failed to submit. | सबमिट करने में विफल। | ಸಲ್ಲಿಸಲು ವಿಫಲವಾಗಿದೆ. | सबमिट करण्यात अयशस्वी. | சமர்ப்பிக்க முடியவில்லை. |
| `courses.quiz.question.answerAllError` | Please answer every question before submitting. | सबमिट करने से पहले कृपया हर प्रश्न का उत्तर दें। | ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಪ್ರತಿಯೊಂದು ಪ್ರಶ್ನೆಗೆ ಉತ್ತರಿಸಿ. | सबमिट करण्यापूर्वी कृपया प्रत्येक प्रश्नाचे उत्तर द्या. | சமர்ப்பிக்கும் முன் தயவுசெய்து ஒவ்வொரு கேள்விக்கும் பதிலளிக்கவும். |
| `courses.quiz.question.submitError` | Failed to submit quiz. | क्विज़ सबमिट करने में विफल। | ಕ್ವಿಜ್ ಸಲ್ಲಿಸಲು ವಿಫಲವಾಗಿದೆ. | क्विझ सबमिट करण्यात अयशस्वी. | வினாடி வினாவைச் சமர்ப்பிக்க முடியவில்லை. |
| `courses.quiz.question.minWordsHint` | At least {{min}} words | कम से कम {{min}} शब्द | ಕನಿಷ್ಠ {{min}} ಪದಗಳು | किमान {{min}} शब्द | குறைந்தது {{min}} சொற்கள் |
| `courses.quiz.question.unsupportedType` | Unsupported question type. | यह प्रश्न प्रकार समर्थित नहीं है। | ಈ ಪ್ರಶ್ನೆಯ ಪ್ರಕಾರವನ್ನು ಬೆಂಬಲಿಸಲಾಗುವುದಿಲ್ಲ. | हा प्रश्न प्रकार समर्थित नाही. | இந்தக் கேள்வி வகை ஆதரிக்கப்படவில்லை. |
| `courses.quiz.question.resultBanner` | {{status}} — {{awarded}}/{{possible}} pts | {{status}} — {{awarded}}/{{possible}} अंक | {{status}} — {{awarded}}/{{possible}} ಅಂಕಗಳು | {{status}} — {{awarded}}/{{possible}} गुण | {{status}} — {{awarded}}/{{possible}} மதிப்பெண்கள் |
| `courses.quiz.results.attemptsUsedNoMax` | Attempt {{used}} | प्रयास {{used}} | ಪ್ರಯತ್ನ {{used}} | प्रयत्न {{used}} | முயற்சி {{used}} |
| `courses.quiz.results.scoreSummary` | Score: {{score}}% (pass: {{pass}}%) | स्कोर: {{score}}% (पास: {{pass}}%) | ಸ್ಕೋರ್: {{score}}% (ಉತ್ತೀರ್ಣ: {{pass}}%) | स्कोअर: {{score}}% (उत्तीर्ण: {{pass}}%) | மதிப்பெண்: {{score}}% (தேர்ச்சி: {{pass}}%) |
| `preferences.title` | Preferences | प्राथमिकताएं | ಆದ್ಯತೆಗಳು | प्राधान्ये | விருப்பங்கள் |
| `preferences.defaultLanguage` | Default simulation language | डिफ़ॉल्ट सिमुलेशन भाषा | ಡೀಫಾಲ್ಟ್ ಸಿಮ್ಯುಲೇಶನ್ ಭಾಷೆ | डीफॉल्ट सिमुलेशन भाषा | இயல்புநிலை சிமுலேஷன் மொழி |
| `review.error.loadReviewFailed` | Failed to load review | समीक्षा लोड करने में विफल | ವಿಮರ್ಶೆಯನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | पुनरावलोकन लोड करण्यात अयशस्वी | மதிப்பாய்வை ஏற்ற முடியவில்லை |
| `review.error.loadReactionsFailed` | Failed to load reactions | प्रतिक्रियाएं लोड करने में विफल | ಪ್ರತಿಕ್ರಿಯೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | प्रतिक्रिया लोड करण्यात अयशस्वी | எதிர்வினைகளை ஏற்ற முடியவில்லை |
| `simulations.viewFeedback` | View feedback | फीडबैक देखें | ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ವೀಕ್ಷಿಸಿ | अभिप्राय पहा | கருத்தைக் காண்க |
| `errors.loadSession` | Failed to load session | सत्र लोड करने में विफल | ಸೆಷನ್ ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | सत्र लोड करण्यात अयशस्वी | அமர்வை ஏற்ற முடியவில்லை |
| `notifications.title` | Notifications | सूचनाएं | ಅಧಿಸೂಚನೆಗಳು | सूचना | அறிவிப்புகள் |
| `notifications.markAllRead` | Mark all read | सभी को पढ़ा हुआ चिह्नित करें | ಎಲ್ಲವನ್ನೂ ಓದಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ | सर्व वाचले म्हणून चिन्हांकित करा | அனைத்தையும் படித்ததாகக் குறி |
| `notifications.empty` | You're all caught up — no notifications yet. | आप पूरी तरह अपडेट हैं — अभी कोई सूचना नहीं है। | ನೀವು ಎಲ್ಲವನ್ನೂ ನೋಡಿದ್ದೀರಿ — ಇನ್ನೂ ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ. | तुम्ही सर्व पाहिले आहे — अद्याप कोणत्याही सूचना नाहीत. | நீங்கள் அனைத்தையும் பார்த்துவிட்டீர்கள் — இன்னும் அறிவிப்புகள் எதுவும் இல்லை. |
| `notifications.loadError` | Failed to load notifications | सूचनाएं लोड करने में विफल | ಅಧಿಸೂಚನೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | सूचना लोड करण्यात अयशस्वी | அறிவிப்புகளை ஏற்ற முடியவில்லை |
| `roleplayVoice.disconnect` | Disconnect | डिस्कनेक्ट करें | ಸಂಪರ್ಕ ಕಡಿತಗೊಳಿಸಿ | डिस्कनेक्ट करा | துண்டி |
| `scribe.notificationTitle` | Recording session | सत्र रिकॉर्ड हो रहा है | ಸೆಷನ್ ರೆಕಾರ್ಡ್ ಆಗುತ್ತಿದೆ | सत्र रेकॉर्ड होत आहे | அமர்வு பதிவாகிறது |
| `scribe.notificationText` | Ally is recording this session. | Ally इस सत्र को रिकॉर्ड कर रहा है। | Ally ಈ ಸೆಷನ್ ಅನ್ನು ರೆಕಾರ್ಡ್ ಮಾಡುತ್ತಿದೆ. | Ally हे सत्र रेकॉर्ड करत आहे. | Ally இந்த அமர்வைப் பதிவு செய்கிறது. |

## Article reading experiences (8)

`courses.article.*` keys added 2026-11-09 for the article Magazine and Cards layouts, highlight boxes and key takeaways. Written for this app (no RN source), using the words the article player already uses (त्वरित जाँच / ತ್ವರಿತ ಪರಿಶೀಲನೆ / त्वरित तपासणी / விரைவு சோதனை for "Quick check"). Needs a native speaker's read.

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `courses.article.takeaways` | Key takeaways | मुख्य बातें | ಮುಖ್ಯ ಅಂಶಗಳು | महत्त्वाचे मुद्दे | முக்கியக் குறிப்புகள் |
| `courses.article.minRead` | {{count}} min read | {{count}} मिनट में पढ़ें | {{count}} ನಿಮಿಷದ ಓದು | {{count}} मिनिटांचे वाचन | {{count}} நிமிட வாசிப்பு |
| `courses.article.quickChecks_one` | {{count}} quick check | {{count}} त्वरित जाँच | {{count}} ತ್ವರಿತ ಪರಿಶೀಲನೆ | {{count}} त्वरित तपासणी | {{count}} விரைவு சோதனை |
| `courses.article.quickChecks_other` | {{count}} quick checks | {{count}} त्वरित जाँच | {{count}} ತ್ವರಿತ ಪರಿಶೀಲನೆಗಳು | {{count}} त्वरित तपासण्या | {{count}} விரைவு சோதனைகள் |
| `courses.article.startReading` | Start reading | पढ़ना शुरू करें | ಓದಲು ಪ್ರಾರಂಭಿಸಿ | वाचायला सुरुवात करा | படிக்கத் தொடங்கவும் |
| `courses.article.callout.say` | Try saying | ऐसे कहकर देखें | ಹೀಗೆ ಹೇಳಿ ನೋಡಿ | असे म्हणून पाहा | இப்படிச் சொல்லிப் பாருங்கள் |
| `courses.article.callout.info` | Good to know | जानने योग्य बात | ತಿಳಿದಿರಲಿ | हे जाणून घ्या | தெரிந்துகொள்ளுங்கள் |
| `courses.article.callout.warn` | Watch out | सावधान रहें | ಎಚ್ಚರಿಕೆ | सावध राहा | கவனம் |

## Voice note failures (2)

Copied word for word from the helpline web app's locale files, which use the same keys. Needs a native speaker's read.

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `calls.createNote.voice.extractionFailed` | We saved what you dictated, but couldn't fill the fields from it. Please fill them in below, or try recording again. | आपने जो बोला वह सहेज लिया गया है, लेकिन उससे फ़ील्ड नहीं भरे जा सके। कृपया नीचे भरें, या दोबारा रिकॉर्ड करें। | ನೀವು ಹೇಳಿದ್ದನ್ನು ಉಳಿಸಲಾಗಿದೆ, ಆದರೆ ಅದರಿಂದ ಕ್ಷೇತ್ರಗಳನ್ನು ಭರ್ತಿ ಮಾಡಲಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೆಳಗೆ ಭರ್ತಿ ಮಾಡಿ, ಅಥವಾ ಮತ್ತೆ ರೆಕಾರ್ಡ್ ಮಾಡಿ. | तुम्ही जे सांगितले ते जतन केले आहे, पण त्यातून फील्ड भरता आली नाहीत. कृपया खाली भरा, किंवा पुन्हा रेकॉर्ड करा. | நீங்கள் சொன்னது சேமிக்கப்பட்டது, ஆனால் அதிலிருந்து புலங்களை நிரப்ப முடியவில்லை. கீழே நிரப்பவும், அல்லது மீண்டும் பதிவு செய்யவும். |
| `calls.createNote.voice.notEnabled` | Voice notes aren't switched on for your organisation. Ask an administrator to enable them. | आपके संगठन के लिए वॉइस नोट चालू नहीं हैं। कृपया प्रशासक से इन्हें चालू करने को कहें। | ನಿಮ್ಮ ಸಂಸ್ಥೆಗೆ ಧ್ವನಿ ಟಿಪ್ಪಣಿಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿಲ್ಲ. ಅವುಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲು ನಿರ್ವಾಹಕರನ್ನು ಕೇಳಿ. | तुमच्या संस्थेसाठी व्हॉइस नोट्स सुरू केलेले नाहीत. ते सुरू करण्यासाठी प्रशासकाला सांगा. | உங்கள் நிறுவனத்திற்கு குரல் குறிப்புகள் இயக்கப்படவில்லை. அவற்றை இயக்க நிர்வாகியிடம் கேட்கவும். |

## Not referenced by the app today (80)

These keys are in `en.json` but no code in `lib/` refers to them by name. Most are left over from the early development screens (`home.*`, the `scribe.*` and `conferenceListening.*` debug labels). They are translated only so every locale has every key; they could be deleted instead.

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `auth.login.otp.emptyCodeError` | Enter the code. | कोड दर्ज करें। | ಕೋಡ್ ಅನ್ನು ನಮೂದಿಸಿ. | कोड प्रविष्ट करा. | குறியீட்டை உள்ளிடவும். |
| `auth.login.otp.useDifferentEmail` | Use a different email | कोई दूसरा ईमेल उपयोग करें | ಬೇರೆ ಇಮೇಲ್ ಬಳಸಿ | वेगळा ईमेल वापरा | வேறு மின்னஞ்சலைப் பயன்படுத்தவும் |
| `completeProfile.phoneLabel` | Phone (optional) | फ़ोन (वैकल्पिक) | ಫೋನ್ (ಐಚ್ಛಿಕ) | फोन (पर्यायी) | தொலைபேசி (விருப்பத்தேர்வு) |
| `completeProfile.required` | Required | आवश्यक | ಅಗತ್ಯವಿದೆ | आवश्यक | தேவை |
| `boxBreathing.title` | Box breathing | बॉक्स ब्रीदिंग | ಬಾಕ್ಸ್ ಉಸಿರಾಟ | बॉक्स ब्रीदिंग | பாக்ஸ் சுவாசம் |
| `calls.sessionNumber` | Session #{{id}} | सत्र #{{id}} | ಸೆಷನ್ #{{id}} | सत्र #{{id}} | அமர்வு #{{id}} |
| `common.backToHome` | Back to home | होम पर वापस जाएं | ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ | होमवर परत जा | முகப்புக்குத் திரும்பு |
| `community.yourRank` | Your rank | आपकी रैंक | ನಿಮ್ಮ ಶ್ರೇಣಿ | तुमचा रँक | உங்கள் தரவரிசை |
| `community.loadError` | Failed to load leaderboard | लीडरबोर्ड लोड करने में विफल | ಲೀಡರ್‌ಬೋರ್ಡ್ ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | लीडरबोर्ड लोड करण्यात अयशस्वी | லீடர்போர்டை ஏற்ற முடியவில்லை |
| `courses.enroll` | Enroll | नामांकन करें | ನೋಂದಾಯಿಸಿ | नोंदणी करा | பதிவு செய் |
| `courses.listLoadFailed` | Couldn't load your courses. | आपके कोर्स लोड नहीं हो सके। | ನಿಮ್ಮ ಕೋರ್ಸ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. | तुमचे कोर्स लोड करता आले नाहीत. | உங்கள் பாடங்களை ஏற்ற முடியவில்லை. |
| `postSim.feedback.ratingRequired` | Please select a rating. | कृपया एक रेटिंग चुनें। | ದಯವಿಟ್ಟು ರೇಟಿಂಗ್ ಆಯ್ಕೆಮಾಡಿ. | कृपया रेटिंग निवडा. | தயவுசெய்து ஒரு மதிப்பீட்டைத் தேர்ந்தெடுக்கவும். |
| `postSim.feedback.ratingPrompt` | How did that session go? | यह सत्र कैसा रहा? | ಈ ಸೆಷನ್ ಹೇಗಿತ್ತು? | हे सत्र कसे झाले? | இந்த அமர்வு எப்படி இருந்தது? |
| `postSim.feedback.commentLabel` | Any comments? (optional) | कोई टिप्पणी? (वैकल्पिक) | ಏನಾದರೂ ಕಾಮೆಂಟ್‌ಗಳಿವೆಯೇ? (ಐಚ್ಛಿಕ) | काही टिप्पणी? (पर्यायी) | ஏதேனும் கருத்துகள் உள்ளதா? (விருப்பத்தேர்வு) |
| `postSim.feedback.sessionDuration` | {{minutes}} min session | {{minutes}} मिनट का सत्र | {{minutes}} ನಿಮಿಷದ ಸೆಷನ್ | {{minutes}} मिनिटांचे सत्र | {{minutes}} நிமிட அமர்வு |
| `postSim.feedback.whatWentWell` | What went well | क्या अच्छा रहा | ಯಾವುದು ಚೆನ್ನಾಗಿ ನಡೆಯಿತು | काय चांगले झाले | எது சிறப்பாக அமைந்தது |
| `postSim.feedback.areasForImprovement` | Areas for improvement | सुधार के क्षेत्र | ಸುಧಾರಣೆಯ ಕ್ಷೇತ್ರಗಳು | सुधारणेची क्षेत्रे | மேம்படுத்த வேண்டிய பகுதிகள் |
| `profile.settings.nameNotSet` | (name not set) | (नाम सेट नहीं है) | (ಹೆಸರನ್ನು ಹೊಂದಿಸಲಾಗಿಲ್ಲ) | (नाव सेट केलेले नाही) | (பெயர் அமைக்கப்படவில்லை) |
| `review.error.loadCommentsFailed` | Failed to load comments | टिप्पणियाँ लोड करने में विफल | ಕಾಮೆಂಟ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | टिप्पण्या लोड करण्यात अयशस्वी | கருத்துகளை ஏற்ற முடியவில்லை |
| `review.error.loadThreadsFailed` | Failed to load threads | थ्रेड लोड करने में विफल | ಥ್ರೆಡ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | थ्रेड्स लोड करण्यात अयशस्वी | இழைகளை ஏற்ற முடியவில்லை |
| `review.details.threadsTab` | Threads | थ्रेड | ಥ್ರೆಡ್‌ಗಳು | थ्रेड्स | இழைகள் |
| `review.details.clientSaid` | Client said | क्लाइंट ने कहा | ಕ್ಲೈಂಟ್ ಹೇಳಿದ್ದು | क्लायंट म्हणाले | வாடிக்கையாளர் கூறியது |
| `review.details.learnerSaid` | Learner said | सीखने वाले ने कहा | ಕಲಿಯುವವರು ಹೇಳಿದ್ದು | शिकणारे म्हणाले | கற்பவர் கூறியது |
| `review.details.loadMoreRepliesOne` | Load 1 more reply | 1 और जवाब लोड करें | ಇನ್ನೂ 1 ಉತ್ತರವನ್ನು ಲೋಡ್ ಮಾಡಿ | आणखी 1 उत्तर लोड करा | மேலும் 1 பதிலை ஏற்று |
| `review.details.loadMoreReplies` | Load {{count}} more replies | {{count}} और जवाब लोड करें | ಇನ್ನೂ {{count}} ಉತ್ತರಗಳನ್ನು ಲೋಡ್ ಮಾಡಿ | आणखी {{count}} उत्तरे लोड करा | மேலும் {{count}} பதில்களை ஏற்று |
| `review.addNoteCaption` | Add a note for your reviewer (optional): | अपने समीक्षक के लिए एक नोट जोड़ें (वैकल्पिक): | ನಿಮ್ಮ ವಿಮರ್ಶಕರಿಗೆ ಒಂದು ಟಿಪ್ಪಣಿ ಸೇರಿಸಿ (ಐಚ್ಛಿಕ): | तुमच्या समीक्षकासाठी एक टीप जोडा (पर्यायी): | உங்கள் மதிப்பாய்வாளருக்கு ஒரு குறிப்பைச் சேர்க்கவும் (விருப்பத்தேர்வு): |
| `review.shareFailed` | Failed to share for review | समीक्षा के लिए साझा करने में विफल | ವಿಮರ್ಶೆಗಾಗಿ ಹಂಚಿಕೊಳ್ಳಲು ವಿಫಲವಾಗಿದೆ | पुनरावलोकनासाठी शेअर करण्यात अयशस्वी | மதிப்பாய்வுக்குப் பகிர முடியவில்லை |
| `callSummary.startedLabel` | Started | शुरू हुआ | ಪ್ರಾರಂಭವಾಯಿತು | सुरू झाले | தொடங்கியது |
| `callSummary.endedLabel` | Ended | समाप्त हुआ | ಕೊನೆಗೊಂಡಿತು | संपले | முடிந்தது |
| `callSummary.scoreLabel` | Score | स्कोर | ಸ್ಕೋರ್ | स्कोअर | மதிப்பெண் |
| `callSummary.saveChanges` | Save changes | बदलाव सहेजें | ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ | बदल सेव्ह करा | மாற்றங்களைச் சேமி |
| `callSummary.noChanges` | No changes | कोई बदलाव नहीं | ಯಾವುದೇ ಬದಲಾವಣೆಗಳಿಲ್ಲ | कोणतेही बदल नाहीत | மாற்றங்கள் இல்லை |
| `simulations.failedToLoadCases` | Failed to load cases | केस लोड करने में विफल | ಕೇಸ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | केसेस लोड करण्यात अयशस्वी | வழக்குகளை ஏற்ற முடியவில்லை |
| `simulations.failedToLoadScenarios` | Failed to load scenarios | परिदृश्य लोड करने में विफल | ಸನ್ನಿವೇಶಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ | परिस्थिती लोड करण्यात अयशस्वी | சூழ்நிலைகளை ஏற்ற முடியவில்லை |
| `simulations.creditsRemaining` | {{count}} credits | {{count}} क्रेडिट | {{count}} ಕ್ರೆಡಿಟ್‌ಗಳು | {{count}} क्रेडिट्स | {{count}} கிரெடிட்கள் |
| `simulations.scenarioFallbackTitle` | Scenario {{id}} | परिदृश्य {{id}} | ಸನ್ನಿವೇಶ {{id}} | परिस्थिती {{id}} | சூழ்நிலை {{id}} |
| `bugReport.emptyError` | Please describe the issue. | कृपया समस्या का वर्णन करें। | ದಯವಿಟ್ಟು ಸಮಸ್ಯೆಯನ್ನು ವಿವರಿಸಿ. | कृपया समस्येचे वर्णन करा. | தயவுசெய்து சிக்கலை விவரிக்கவும். |
| `home.phase0Shell` | Phase 0 shell — authenticated. | फ़ेज़ 0 शेल — प्रमाणित। | ಹಂತ 0 ಶೆಲ್ — ದೃಢೀಕರಿಸಲಾಗಿದೆ. | फेज 0 शेल — प्रमाणित. | கட்டம் 0 ஷெல் — அங்கீகரிக்கப்பட்டது. |
| `home.courses` | Phase 2: Courses | फ़ेज़ 2: कोर्स | ಹಂತ 2: ಕೋರ್ಸ್‌ಗಳು | फेज 2: कोर्स | கட்டம் 2: பாடங்கள் |
| `home.profile` | Phase 2: Profile | फ़ेज़ 2: प्रोफ़ाइल | ಹಂತ 2: ಪ್ರೊಫೈಲ್ | फेज 2: प्रोफाइल | கட்டம் 2: சுயவிவரம் |
| `home.notifications` | Phase 2: Notifications | फ़ेज़ 2: सूचनाएं | ಹಂತ 2: ಅಧಿಸೂಚನೆಗಳು | फेज 2: सूचना | கட்டம் 2: அறிவிப்புகள் |
| `home.simulations` | Phase 3: Simulations | फ़ेज़ 3: सिमुलेशन | ಹಂತ 3: ಸಿಮ್ಯುಲೇಶನ್‌ಗಳು | फेज 3: सिमुलेशन्स | கட்டம் 3: சிமுலேஷன்கள் |
| `home.leaderboard` | Phase 4: Leaderboard | फ़ेज़ 4: लीडरबोर्ड | ಹಂತ 4: ಲೀಡರ್‌ಬೋರ್ಡ್ | फेज 4: लीडरबोर्ड | கட்டம் 4: லீடர்போர்டு |
| `home.achievements` | Phase 4: Achievements | फ़ेज़ 4: उपलब्धियां | ಹಂತ 4: ಸಾಧನೆಗಳು | फेज 4: कामगिरी | கட்டம் 4: சாதனைகள் |
| `home.bugReport` | Phase 4: Report a bug | फ़ेज़ 4: बग की रिपोर्ट करें | ಹಂತ 4: ದೋಷವನ್ನು ವರದಿ ಮಾಡಿ | फेज 4: बगची तक्रार करा | கட்டம் 4: பிழையைப் புகாரளி |
| `home.search` | Phase 4: Search | फ़ेज़ 4: खोजें | ಹಂತ 4: ಹುಡುಕಿ | फेज 4: शोधा | கட்டம் 4: தேடல் |
| `home.reviews` | Phase 4: Reviews | फ़ेज़ 4: समीक्षाएं | ಹಂತ 4: ವಿಮರ್ಶೆಗಳು | फेज 4: पुनरावलोकने | கட்டம் 4: மதிப்பாய்வுகள் |
| `home.callLog` | Phase 4: Call log | फ़ेज़ 4: कॉल लॉग | ಹಂತ 4: ಕಾಲ್ ಲಾಗ್ | फेज 4: कॉल लॉग | கட்டம் 4: அழைப்புப் பதிவு |
| `home.community` | Phase 4: Community | फ़ेज़ 4: समुदाय | ಹಂತ 4: ಸಮುದಾಯ | फेज 4: समुदाय | கட்டம் 4: சமூகம் |
| `home.boxBreathing` | Phase 4: Box breathing | फ़ेज़ 4: बॉक्स ब्रीदिंग | ಹಂತ 4: ಬಾಕ್ಸ್ ಉಸಿರಾಟ | फेज 4: बॉक्स ब्रीदिंग | கட்டம் 4: பாக்ஸ் சுவாசம் |
| `home.cases` | Phase 4: Cases | फ़ेज़ 4: केस | ಹಂತ 4: ಕೇಸ್‌ಗಳು | फेज 4: केसेस | கட்டம் 4: வழக்குகள் |
| `home.scribe` | Phase 1: Scribe recording | फ़ेज़ 1: स्क्राइब रिकॉर्डिंग | ಹಂತ 1: ಸ್ಕ್ರೈಬ್ ರೆಕಾರ್ಡಿಂಗ್ | फेज 1: स्क्राइब रेकॉर्डिंग | கட்டம் 1: ஸ்க்ரைப் பதிவு |
| `home.roleplay` | Phase 1: Roleplay voice | फ़ेज़ 1: रोलप्ले वॉइस | ಹಂತ 1: ರೋಲ್‌ಪ್ಲೇ ಧ್ವನಿ | फेज 1: रोलप्ले व्हॉइस | கட்டம் 1: ரோல்ப்ளே குரல் |
| `roleplayVoice.title` | Roleplay voice | रोलप्ले वॉइस | ರೋಲ್‌ಪ್ಲೇ ಧ್ವನಿ | रोलप्ले व्हॉइस | ரோல்ப்ளே குரல் |
| `roleplayVoice.connect` | Connect | कनेक्ट करें | ಸಂಪರ್ಕಿಸಿ | कनेक्ट करा | இணை |
| `roleplayVoice.connectedToRoom` | Connected to room | रूम से कनेक्ट है | ರೂಮ್‌ಗೆ ಸಂಪರ್ಕಗೊಂಡಿದೆ | रूमशी कनेक्ट आहे | ரூமுடன் இணைக்கப்பட்டது |
| `roleplayVoice.notConnected` | Not connected | कनेक्ट नहीं है | ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ | कनेक्ट नाही | இணைக்கப்படவில்லை |
| `scribe.title` | Scribe recording (Phase 1) | स्क्राइब रिकॉर्डिंग (फ़ेज़ 1) | ಸ್ಕ್ರೈಬ್ ರೆಕಾರ್ಡಿಂಗ್ (ಹಂತ 1) | स्क्राइब रेकॉर्डिंग (फेज 1) | ஸ்க்ரைப் பதிவு (கட்டம் 1) |
| `scribe.recording` | Recording | रिकॉर्डिंग | ರೆಕಾರ್ಡಿಂಗ್ | रेकॉर्डिंग | பதிவாகிறது |
| `scribe.notRecording` | Not recording | रिकॉर्डिंग नहीं हो रही | ರೆಕಾರ್ಡ್ ಆಗುತ್ತಿಲ್ಲ | रेकॉर्डिंग होत नाही | பதிவாகவில்லை |
| `scribe.socketLabel` | Socket | सॉकेट | ಸಾಕೆಟ್ | सॉकेट | சாக்கெட் |
| `scribe.connected` | connected | कनेक्टेड | ಸಂಪರ್ಕಗೊಂಡಿದೆ | कनेक्टेड | இணைக்கப்பட்டது |
| `scribe.disconnected` | disconnected | डिस्कनेक्टेड | ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ | डिस्कनेक्टेड | துண்டிக்கப்பட்டது |
| `scribe.chunksSent` | Audio chunks sent: {{count}} | भेजे गए ऑडियो चंक: {{count}} | ಕಳುಹಿಸಲಾದ ಆಡಿಯೊ ತುಣುಕುಗಳು: {{count}} | पाठवलेले ऑडिओ चंक: {{count}} | அனுப்பப்பட்ட ஆடியோ துண்டுகள்: {{count}} |
| `scribe.startRecording` | Start recording | रिकॉर्डिंग शुरू करें | ರೆಕಾರ್ಡಿಂಗ್ ಪ್ರಾರಂಭಿಸಿ | रेकॉर्डिंग सुरू करा | பதிவைத் தொடங்கு |
| `scribe.stop` | Stop | रोकें | ನಿಲ್ಲಿಸಿ | थांबवा | நிறுத்து |
| `scribe.testingHint` | Lock the screen or switch apps while recording to verify the foreground service keeps audio chunks flowing — this is the exact failure mode this rewrite exists to fix. | रिकॉर्डिंग के दौरान स्क्रीन लॉक करें या ऐप बदलें, ताकि पुष्टि हो सके कि फ़ोरग्राउंड सर्विस ऑडियो चंक भेजती रहती है — यही वह समस्या है जिसे ठीक करने के लिए यह री-राइट बनाया गया है। | ರೆಕಾರ್ಡಿಂಗ್ ಮಾಡುವಾಗ ಸ್ಕ್ರೀನ್ ಲಾಕ್ ಮಾಡಿ ಅಥವಾ ಆ್ಯಪ್ ಬದಲಾಯಿಸಿ, ಫೋರ್‌ಗ್ರೌಂಡ್ ಸೇವೆ ಆಡಿಯೊ ತುಣುಕುಗಳನ್ನು ಕಳುಹಿಸುತ್ತಲೇ ಇದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಲು — ಈ ಪುನರ್‌ರಚನೆಯು ಸರಿಪಡಿಸಲು ಉದ್ದೇಶಿಸಿರುವ ಸಮಸ್ಯೆ ಇದೇ. | रेकॉर्डिंग सुरू असताना स्क्रीन लॉक करा किंवा अ‍ॅप बदला, जेणेकरून फोरग्राउंड सर्व्हिस ऑडिओ चंक पाठवत राहते याची खात्री होईल — हा री-राइट नेमकी हीच समस्या सोडवण्यासाठी आहे. | பதிவு செய்யும்போது திரையைப் பூட்டவும் அல்லது செயலியை மாற்றவும், ஃபோர்கிரவுண்ட் சேவை ஆடியோ துண்டுகளைத் தொடர்ந்து அனுப்புகிறதா என்பதைச் சரிபார்க்க — இந்த மறுஎழுதுதல் சரிசெய்யவே உருவாக்கப்பட்ட சிக்கல் இதுதான். |
| `conferenceListening.title` | Conference call (Phase 1) | कॉन्फ़्रेंस कॉल (फ़ेज़ 1) | ಕಾನ್ಫರೆನ್ಸ್ ಕಾಲ್ (ಹಂತ 1) | कॉन्फरन्स कॉल (फेज 1) | கூட்ட அழைப்பு (கட்டம் 1) |
| `conferenceListening.connecting` | Connecting to call... | कॉल से कनेक्ट हो रहा है... | ಕಾಲ್‌ಗೆ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ... | कॉलशी कनेक्ट होत आहे... | அழைப்புடன் இணைக்கிறது... |
| `conferenceListening.socketLabel` | Socket | सॉकेट | ಸಾಕೆಟ್ | सॉकेट | சாக்கெட் |
| `conferenceListening.connected` | connected | कनेक्टेड | ಸಂಪರ್ಕಗೊಂಡಿದೆ | कनेक्टेड | இணைக்கப்பட்டது |
| `conferenceListening.disconnected` | disconnected | डिस्कनेक्टेड | ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ | डिस्कनेक्टेड | துண்டிக்கப்பட்டது |
| `conferenceListening.waitingForClient` | Waiting for the client to join | क्लाइंट के जुड़ने की प्रतीक्षा की जा रही है | ಕ್ಲೈಂಟ್ ಸೇರಲು ಕಾಯಲಾಗುತ್ತಿದೆ | क्लायंट सामील होण्याची वाट पाहत आहे | வாடிக்கையாளர் இணைவதற்காகக் காத்திருக்கிறது |
| `conferenceListening.clientJoined` | Client joined | क्लाइंट जुड़ गया | ಕ್ಲೈಂಟ್ ಸೇರಿದ್ದಾರೆ | क्लायंट सामील झाले | வாடிக்கையாளர் இணைந்தார் |
| `conferenceListening.audioChunksReceived` | Audio chunks received: {{count}} | प्राप्त ऑडियो चंक: {{count}} | ಸ್ವೀಕರಿಸಿದ ಆಡಿಯೊ ತುಣುಕುಗಳು: {{count}} | मिळालेले ऑडिओ चंक: {{count}} | பெறப்பட்ட ஆடியோ துண்டுகள்: {{count}} |
| `conferenceListening.nudgesReceived` | Nudges received: {{count}} | प्राप्त सुझाव: {{count}} | ಸ್ವೀಕರಿಸಿದ ಸಲಹೆಗಳು: {{count}} | मिळालेल्या सूचना: {{count}} | பெறப்பட்ட பரிந்துரைகள்: {{count}} |
| `conferenceListening.pause` | Pause nudges | सुझाव रोकें | ಸಲಹೆಗಳನ್ನು ವಿರಾಮಗೊಳಿಸಿ | सूचना थांबवा | பரிந்துரைகளை இடைநிறுத்து |
| `conferenceListening.resume` | Resume nudges | सुझाव फिर से शुरू करें | ಸಲಹೆಗಳನ್ನು ಪುನರಾರಂಭಿಸಿ | सूचना पुन्हा सुरू करा | பரிந்துரைகளைத் தொடர் |
| `conferenceListening.endSession` | End session | सत्र समाप्त करें | ಸೆಷನ್ ಕೊನೆಗೊಳಿಸಿ | सत्र थांबवा | அமர்வை முடி |
| `conferenceListening.callEnded` | The call has ended | कॉल समाप्त हो गई है | ಕಾಲ್ ಕೊನೆಗೊಂಡಿದೆ | कॉल संपला आहे | அழைப்பு முடிந்தது |

## "Your debrief" (Debrief agent) (83)

`postSim.debriefCards.*`, added 2026-10-30: one machine translation (gpt-4.1) shared by the web helpline, the React Native app and this app, written to match the words the existing Debrief tab already uses for "debrief" and "Ally" in each language. Needs a native speaker's read like the rest of this page. 2026-11-02: +17 keys (`postSim.debriefCards.{distress,practise,reply,listen}.*`) and a changed `importantMoment.support` (now ends "…you can talk to:" before the support lines), copied verbatim from the web helpline's locale files, same machine translation. 2026-11-02 (later): +11 keys (`postSim.debriefCards.working.steps.*` (8), `corrections.corrected`, `supervisor.canRead`, `ready.announce`), copied verbatim from the web helpline's locale files, same machine translation. Then +11 more (`postSim.debriefCards.supervisor.*` other than `canRead`, for the Roleplay Logs supervisor view), same source. 2026-11-12: +21 keys (`postSim.debriefCards.{failed,offline,explainer,pulse}.*` — the didn't-load and offline states, the "How Ally writes your debrief" sheet, the post-launch pulse) and `onItsWay` now ends "We'll let you know." in every language; written by Claude for both this app and the web helpline (the web has the same keys except `offline.*`), not by the i18n:sync script. Needs a native speaker's read like the rest of this page. 2026-11-13: +8 keys `postSim.debriefCards.progressCard.{title,focus,showMore,showLess,trends.*}` (the "Your last {n} sessions" card), written by Claude for both apps; `progressCard.skills.*` (14) copied verbatim from the web helpline's `helplineWorkspace.skills.*`. Needs a native speaker's read.

2026-11-12 (later): +3 keys for the "taking longer + Check again" state (plan §7.5, §10.3) and +1 (`notAvailable`) for an organisation whose debriefs were stopped (FR-46), written by Claude for both this app and the web helpline, same terms as `onItsWay`. Needs a native speaker's read:

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `postSim.debriefCards.takingLonger.body` | This is taking longer than usual. I'll let you know when it's ready. | इसमें सामान्य से ज़्यादा समय लग रहा है। तैयार होते ही मैं आपको बता दूँगा। | ಇದು ಸಾಮಾನ್ಯಕ್ಕಿಂತ ಹೆಚ್ಚು ಸಮಯ ತೆಗೆದುಕೊಳ್ಳುತ್ತಿದೆ. ಸಿದ್ಧವಾದಾಗ ನಾನು ನಿಮಗೆ ತಿಳಿಸುತ್ತೇನೆ. | याला नेहमीपेक्षा जास्त वेळ लागत आहे. ती तयार झाली की मी तुम्हाला कळवेन. | இது வழக்கத்தை விட அதிக நேரம் எடுக்கிறது. தயாரானதும் நான் உங்களுக்குத் தெரிவிக்கிறேன். |
| `postSim.debriefCards.takingLonger.checkAgain` | Check again | फिर से देखें | ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ | पुन्हा तपासा | மீண்டும் பார்க்கவும் |
| `postSim.debriefCards.takingLonger.checking` | Checking… | देख रहे हैं… | ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ… | तपासत आहे… | பார்க்கிறது… |
| `postSim.debriefCards.notAvailable` | A debrief isn't available for this session. | इस सेशन के लिए डीब्रीफ़ उपलब्ध नहीं है। | ಈ ಸೆಷನ್‌ಗೆ ಡೀಬ್ರೀಫ್ ಲಭ್ಯವಿಲ್ಲ. | या सत्रासाठी डीब्रीफ उपलब्ध नाही. | இந்த அமர்வுக்கு டீப்ரீஃப் கிடைக்கவில்லை. |

## Debrief in a course, Ally's flag answers, Ask Ally closed (7)

Added 2026-11-16 for the learner Debrief fixes (back to the course, Ally's flag answers, Ask Ally closed). Written by Claude for this app only, using the words the Debrief strings above already use (डीब्रीफ़ / ಡೀಬ್ರೀಫ್ / डीब्रीफ / டீப்ரீஃப், and Ally / ಆಲಿ / अ‍ॅली / ஆலி). Needs a native speaker's read.

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `postSim.course.continue` | Continue the course | कोर्स जारी रखें | ಕೋರ್ಸ್ ಮುಂದುವರಿಸಿ | कोर्स पुढे सुरू ठेवा | பாடத்தைத் தொடரவும் |
| `postSim.course.backTo` | Back to {{title}} | {{title}} पर वापस जाएं | {{title}} ಗೆ ಹಿಂತಿರುಗಿ | {{title}} वर परत जा | {{title}} க்குத் திரும்பு |
| `postSim.debriefCards.reply.closed` | You can't ask Ally more about this debrief right now. | अभी आप इस डीब्रीफ़ के बारे में Ally से और नहीं पूछ सकते। | ಈ ಡೀಬ್ರೀಫ್ ಬಗ್ಗೆ ಈಗ ನೀವು ಆಲಿಯನ್ನು ಇನ್ನಷ್ಟು ಕೇಳಲು ಸಾಧ್ಯವಿಲ್ಲ. | या डीब्रीफबद्दल आत्ता तुम्ही अ‍ॅलीला आणखी विचारू शकत नाही. | இந்த டீப்ரீஃப் பற்றி இப்போது நீங்கள் ஆலியிடம் மேலும் கேட்க முடியாது. |
| `postSim.debriefCards.corrections.removedWithReason` | We took out “{{card}}”: {{reason}} | हमने “{{card}}” हटा दिया: {{reason}} | ನಾವು “{{card}}” ಅನ್ನು ತೆಗೆದುಹಾಕಿದ್ದೇವೆ: {{reason}} | आम्ही “{{card}}” काढून टाकले: {{reason}} | “{{card}}” ஐ நீக்கினோம்: {{reason}} |
| `postSim.debriefCards.flag.answer.label` | Ally's answer: | Ally का जवाब: | ಆಲಿಯ ಉತ್ತರ: | अ‍ॅलीचे उत्तर: | ஆலியின் பதில்: |
| `postSim.debriefCards.flag.answer.kept` | Ally looked at this again and kept it. | Ally ने इसे फिर से देखा और इसे वैसा ही रखा। | ಆಲಿ ಇದನ್ನು ಮತ್ತೆ ನೋಡಿ ಹಾಗೆಯೇ ಉಳಿಸಿದೆ. | अ‍ॅलीने हे पुन्हा पाहिले आणि तसेच ठेवले. | ஆலி இதை மீண்டும் பார்த்து அப்படியே வைத்தது. |
| `postSim.debriefCards.flag.answer.corrected` | Ally looked at this again and changed it. | Ally ने इसे फिर से देखा और इसे बदल दिया। | ಆಲಿ ಇದನ್ನು ಮತ್ತೆ ನೋಡಿ ಬದಲಾಯಿಸಿದೆ. | अ‍ॅलीने हे पुन्हा पाहिले आणि बदलले. | ஆலி இதை மீண்டும் பார்த்து மாற்றியது. |

## Debrief: collapsing, retitles, breathing, Reminders (2026-11-18)

Written for this app (no RN source). Needs a native speaker's read. Keys: `postSim.debriefCards.workOnThis` (retitled "What to strengthen"), `postSim.debriefCards.practiseNext` and `postSim.debriefCards.practise.next` (retitled "Try this in your next practice"), `postSim.debriefCards.working.breatheStart`, `.breatheStop`, `.breatheCalm`, and `simulationPage.fromLastDebrief`.

## Marking exercise player — ANNOTATED_ARTIFACT (2026-12-14)

`courses.meta.annotatedArtifact` and the new `courses.annotation.*` keys, added for the Flutter
course player's first support for the `ANNOTATED_ARTIFACT` item type (tap a label, then tap each
transcript/document line it applies to). This item type has no RN source — it never shipped in
the archived React Native app — so there was no existing translation to copy; these were written
for this app only, reusing the words `courses.bucketSort.*`/`courses.quiz.*` already use for the
same ideas ("Not quite", "Unlimited attempts", "Continue", a failed-submit notice). Needs a native
speaker's read.

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `courses.meta.annotatedArtifact` | Marking exercise | मार्किंग अभ्यास | ಗುರುತು ಹಾಕುವ ಅಭ್ಯಾಸ | खुणा करण्याचा सराव | குறியிடும் பயிற்சி |
| `courses.annotation.instructions` | Tap a label, then tap each line it applies to. | एक लेबल पर टैप करें, फिर जिन पंक्तियों पर यह लागू होता है उन पर टैप करें। | ಒಂದು ಲೇಬಲ್ ಅನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ, ನಂತರ ಅದು ಅನ್ವಯವಾಗುವ ಪ್ರತಿಯೊಂದು ಸಾಲಿನ ಮೇಲೆ ಟ್ಯಾಪ್ ಮಾಡಿ. | एक लेबल टॅप करा, नंतर ते लागू होणाऱ्या प्रत्येक ओळीवर टॅप करा. | ஒரு லேபிளைத் தட்டவும், பிறகு அது பொருந்தும் ஒவ்வொரு வரியையும் தட்டவும். |
| `courses.annotation.instructionsPenalty` | Marking a line that doesn't apply costs points, so mark only where you're confident. | ऐसी पंक्ति को चिह्नित करना जहाँ यह लागू नहीं होता, अंक घटाता है, इसलिए केवल वहीं चिह्नित करें जहाँ आपको भरोसा हो। | ಅನ್ವಯಿಸದ ಸಾಲನ್ನು ಗುರುತಿಸುವುದರಿಂದ ಅಂಕಗಳು ಕಡಿಮೆಯಾಗುತ್ತವೆ, ಆದ್ದರಿಂದ ನಿಮಗೆ ಖಚಿತವಿರುವ ಕಡೆ ಮಾತ್ರ ಗುರುತಿಸಿ. | लागू न होणारी ओळ चिन्हांकित केल्याने गुण कमी होतात, त्यामुळे खात्री असेल तिथेच चिन्हांकित करा. | பொருந்தாத வரியைக் குறிப்பது மதிப்பெண்களைக் குறைக்கும், எனவே நீங்கள் உறுதியாக இருக்கும் இடத்தில் மட்டும் குறிக்கவும். |
| `courses.annotation.labelsHeading` | Labels | लेबल | ಲೇಬಲ್‌ಗಳು | लेबल्स | லேபிள்கள் |
| `courses.annotation.markedCount` | {{count}} marked | {{count}} चिह्नित | {{count}} ಗುರುತಿಸಲಾಗಿದೆ | {{count}} चिन्हांकित | {{count}} குறிக்கப்பட்டது |
| `courses.annotation.submit` | Submit | सबमिट करें | ಸಲ್ಲಿಸಿ | सबमिट करा | சமர்ப்பிக்கவும் |
| `courses.annotation.submitFailed` | Something went wrong. Please try again. | कुछ गलत हो गया। कृपया फिर कोशिश करें। | ಏನೋ ತಪ್ಪಾಯಿತು. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ. | काहीतरी चुकले. कृपया पुन्हा प्रयत्न करा. | ஏதோ தவறு நடந்தது. மீண்டும் முயலவும். |
| `courses.annotation.unlimitedAttempts` | Unlimited attempts | असीमित प्रयास | ಅಪರಿಮಿತ ಪ್ರಯತ್ನಗಳು | अमर्याद प्रयत्न | வரம்பற்ற முயற்சிகள் |
| `courses.annotation.attemptsUsed` | Attempt {{used}} of {{max}} | प्रयास {{used}} / {{max}} | ಪ್ರಯತ್ನ {{used}} / {{max}} | प्रयत्न {{used}} / {{max}} | முயற்சி {{used}} / {{max}} |
| `courses.annotation.passed` | Passed | पास | ಪಾಸ್ ಆಗಿದೆ | पास | தேர்ச்சி |
| `courses.annotation.notPassed` | Not quite | बिल्कुल सही नहीं | ಸರಿಯಾಗಿಲ್ಲ | अगदी बरोबर नाही | சரியாக இல்லை |
| `courses.annotation.tallyFound` | Found: {{count}} | मिले: {{count}} | ಸಿಕ್ಕಿದ್ದು: {{count}} | सापडले: {{count}} | கண்டறியப்பட்டது: {{count}} |
| `courses.annotation.tallyMissed` | Missed: {{count}} | छूटे: {{count}} | ತಪ್ಪಿಸಿದ್ದು: {{count}} | चुकले: {{count}} | தவறவிடப்பட்டது: {{count}} |
| `courses.annotation.tallyNotHere` | Not here: {{count}} | यहाँ नहीं: {{count}} | ಇಲ್ಲಿಲ್ಲ: {{count}} | इथे नाही: {{count}} | இங்கு இல்லை: {{count}} |
| `courses.annotation.verdictFound` | Found | मिला | ಸಿಕ್ಕಿದೆ | सापडले | கண்டறியப்பட்டது |
| `courses.annotation.verdictMissed` | Missed | छूटा | ತಪ್ಪಿಸಲಾಗಿದೆ | चुकले | தவறவிடப்பட்டது |
| `courses.annotation.verdictNotHere` | Not here | यहाँ नहीं | ಇಲ್ಲಿಲ್ಲ | इथे नाही | இங்கு இல்லை |
| `courses.annotation.keyHidden` | The answer key stays hidden until you pass or run out of attempts. | जब तक आप पास नहीं हो जाते या आपके प्रयास खत्म नहीं हो जाते, तब तक सही उत्तर छिपे रहेंगे। | ನೀವು ಪಾಸ್ ಆಗುವವರೆಗೆ ಅಥವಾ ನಿಮ್ಮ ಪ್ರಯತ್ನಗಳು ಮುಗಿಯುವವರೆಗೆ ಸರಿಯಾದ ಉತ್ತರ ಗುಪ್ತವಾಗಿರುತ್ತದೆ. | तुम्ही पास होईपर्यंत किंवा तुमचे प्रयत्न संपेपर्यंत योग्य उत्तर लपलेले राहील. | நீங்கள் தேர்ச்சி பெறும் வரை அல்லது உங்கள் முயற்சிகள் முடியும் வரை சரியான பதில் மறைக்கப்பட்டிருக்கும். |
| `courses.annotation.retry` | Try again | फिर कोशिश करें | ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ | पुन्हा प्रयत्न करा | மீண்டும் முயலவும் |
| `courses.annotation.continue` | Continue | आगे बढ़ें | ಮುಂದುವರಿಸಿ | पुढे जा | தொடரவும் |

## Debrief: "we're taking a closer look" notice (2026-11-18)

Shown when a clear risk cue is still left out of a debrief (the debrief itself is shown as before). Written by Claude for this app and the web helpline (`ally-web/apps/ally-helpline-dashboard/src/i18n/locales`, same keys, same text); there is no separate machine-translation note for the web helpline, so this is the record for both. It deliberately promises no contact: it says someone from the team is checking the debrief, in the same words the `onItsWay` string uses for "the Ally team". Needs a native speaker's read.

| Key | English | Hindi | Kannada | Marathi | Tamil |
|---|---|---|---|---|---|
| `postSim.debriefCards.followUp.title` | We're taking a closer look | हम इसे और ध्यान से देख रहे हैं | ನಾವು ಇದನ್ನು ಇನ್ನಷ್ಟು ಹತ್ತಿರದಿಂದ ನೋಡುತ್ತಿದ್ದೇವೆ | आम्ही हे अधिक काळजीपूर्वक पाहत आहोत | நாங்கள் இதை இன்னும் உன்னிப்பாகப் பார்க்கிறோம் |
| `postSim.debriefCards.followUp.body` | Something important came up in this session, so someone from the Ally team is checking this debrief more closely. | इस सेशन में कुछ अहम बात सामने आई, इसलिए Ally टीम का कोई सदस्य इस डीब्रीफ़ को और ध्यान से देख रहा है। | ಈ ಸೆಷನ್‌ನಲ್ಲಿ ಮುಖ್ಯವಾದದ್ದೇನೋ ಬಂದ ಕಾರಣ, ಆಲಿ ತಂಡದ ಒಬ್ಬರು ಈ ಡೀಬ್ರೀಫ್ ಅನ್ನು ಇನ್ನಷ್ಟು ಹತ್ತಿರದಿಂದ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ. | या सत्रात काहीतरी महत्त्वाचे समोर आले, म्हणून अ‍ॅली टीममधील कोणीतरी ही डीब्रीफ अधिक काळजीपूर्वक तपासत आहे. | இந்த அமர்வில் முக்கியமான ஒன்று வந்ததால், ஆலி குழுவில் ஒருவர் இந்த டீப்ரீஃப்பை இன்னும் உன்னிப்பாகச் சரிபார்க்கிறார். |
| `postSim.debriefCards.followUp.support` | If you need support right now, the support lines in this debrief are open any time. | अगर आपको अभी सहायता चाहिए, तो इस डीब्रीफ़ में दी गई सहायता लाइनें हर समय खुली हैं। | ನಿಮಗೆ ಈಗ ಬೆಂಬಲ ಬೇಕಿದ್ದರೆ, ಈ ಡೀಬ್ರೀಫ್‌ನಲ್ಲಿರುವ ಸಹಾಯ ಸಂಖ್ಯೆಗಳು ಯಾವಾಗಲೂ ತೆರೆದಿರುತ್ತವೆ. | तुम्हाला आत्ता मदतीची गरज असल्यास, या डीब्रीफमधील मदत लाइन्स कधीही उपलब्ध आहेत. | இப்போது உங்களுக்கு ஆதரவு தேவைப்பட்டால், இந்த டீப்ரீஃப்பில் உள்ள உதவி எண்கள் எப்போதும் திறந்திருக்கும். |

