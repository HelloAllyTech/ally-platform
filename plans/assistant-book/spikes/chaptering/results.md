# Chaptering prototype results

Model gpt-4o-mini, temperature 0, one call per document. Runs: A alone, B = A repeated, C = added one by one to one growing book, then documents 1 and 2 re-chaptered against the full book.

| Doc | Passages | Lang (script) | Lang (model) | Chapters A | Titles A=B | Grouping A~B (Rand) | Coverage A (missing / duplicated) | Masked before model | Regex PII left in prompt | Titles in doc script | Descriptions one sentence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| en-about | 66 | en | en | 7 | 0.86 | 0.97 | 28 / 0 | - | 0 | yes | 7/7 |
| en-stress | 51 | en | en | 6 | 1.00 | 0.99 | 29 / 4 | - | 0 | yes | 6/6 |
| en-donate | 8 | en | en | 4 | 0.60 | 0.86 | 1 / 0 | {'EMAIL': 2} | 0 | yes | 4/4 |
| en-rural | 24 | en | en | 8 | 1.00 | 0.99 | 2 / 1 | - | 0 | yes | 8/8 |
| hi-stress | 7 | hi | hi | 4 | 1.00 | 1.00 | 0 / 2 | - | 0 | yes | 4/4 |
| hi-helpline | 20 | hi | hi | 4 | 0.60 | 0.91 | ok | {'EMAIL': 24, 'PHONE': 35} | 0 | yes | 4/4 |
| hi-foundation | 24 | hi | hi | 6 | 1.00 | 1.00 | 4 / 0 | - | 0 | yes | 6/6 |
| pdf-headed-clinic | 11 | en | en | 9 | 1.00 | 1.00 | 0 / 1 | {'PHONE': 2, 'EMAIL': 4} | 0 | yes | 9/9 |
| pdf-noheadings-flood | 3 | en | en | 2 | 1.00 | 1.00 | ok | {'PHONE': 2} | 0 | yes | 2/2 |
| pdf-planted-pii | 4 | en | en | 4 | 0.60 | 1.00 | ok | {'PHONE': 3, 'EMAIL': 3, 'ID': 2} | 0 | yes | 4/4 |

Tokens over all 32 calls: 62481 in, 9273 out (mean 1952 in / 289 out per document).

## Coverage failures (model output, before any repair)

- Run A: 7/10 documents had a passage missing or in two chapters; passages missing in total 64 of 218, duplicated 8.
- Run B: 8/10 documents had a passage missing or in two chapters; passages missing in total 68 of 218, duplicated 9.
- Run C: 7/10 documents had a passage missing or in two chapters; passages missing in total 34 of 218, duplicated 15.

## Privacy checks

- Planted document: values still in the prompt after masking: ['Sunita Verma', 'Rakesh'] (names: the regex patterns do not cover names).
- Across all 32 calls, regex-pattern personal data left in a prompt: 0; in a title or description: 0; planted values in an output: 0.

## Stability as the book grows (run C)

- en-about: first pass ['About the Foundation', 'Founder', 'Board of Trustees', 'Meet The Team', 'Donors & Volunteers', 'Testimonials', 'Join our mailing list']; after all 10 documents ['About the Foundation', 'Founder', 'Board of Trustees', 'Meet The Team', 'Donors & Volunteers', 'Testimonials', 'Join our mailing list', 'Mental health matters']; titles kept 7/7.
- en-stress: first pass ['Mental health matters', 'Signs & Symptoms of Stress', 'What causes stress?', 'How can you help yourself?', 'How can you help someone else?', 'Frequently Asked Questions', 'HELPLINES', 'Join our mailing list']; after all 10 documents ['Mental health matters', 'Signs & Symptoms of Stress', 'What causes stress?', 'How can you help yourself?', 'How can you help someone else?', 'Frequently Asked Questions', 'HELPLINES', 'Join our mailing list']; titles kept 8/8.
- Titles reused from an earlier document while the book grew: 32. Book size after 10 documents: 20 chapters.

## Chapters and descriptions, run A

### en-about

- **About the Foundation** (1): This chapter covers the mission and vision of LiveLoveLaugh Foundation.
- **Founder** (1): This chapter discusses the personal journey of the founder and the inception of the foundation.
- **Board of Trustees** (8): This chapter introduces the members of the Board of Trustees and their contributions.
- **Meet The Team** (16): This chapter highlights the key team members and their roles within the foundation.
- **Donors & Volunteers** (7): This chapter provides information about the foundation's donors and their contributions.
- **Testimonials** (3): This chapter shares testimonials from partners and beneficiaries of the foundation's programs.
- **Join our mailing list** (2): This chapter invites readers to join the mailing list and support the foundation.

### en-stress

- **Understanding Stress** (3): This chapter covers the definition, signs, and symptoms of stress.
- **Causes of Stress** (4): This chapter discusses various factors that can lead to stress.
- **Coping Strategies** (7): This chapter provides strategies for managing and alleviating stress.
- **Helping Others** (6): This chapter outlines ways to support someone who is experiencing stress.
- **Frequently Asked Questions** (2): This chapter addresses common questions related to stress and its management.
- **Helplines** (4): This chapter provides resources for seeking help regarding stress.

### en-donate

- **Queries Related To Donation** (4): This chapter addresses common questions about making donations.
- **Join our mailing list** (1): This chapter provides information on how to join our mailing list.
- **Already have an account? Sign In** (1): This chapter explains the sign-in process for existing users.
- **Be a part of the change Donate** (1): This chapter encourages readers to contribute and make a difference.

### en-rural

- **Rural Program** (4): This chapter discusses the Community Mental Health Program aimed at improving mental healthcare in rural areas.
- **Currently the program is operational in -** (6): This chapter lists the districts where the rural program is currently operational.
- **What makes the program sustainable?** (1): This chapter explains the sustainable model of mental healthcare delivery in rural communities.
- **The Way Forward** (1): This chapter outlines the future plans for scaling the rural program and enhancing mental healthcare access.
- **Since Launch In 2016** (7): This chapter provides statistics on the program's reach and impact since its launch.
- **Stories of Hope** (1): This chapter shares inspiring stories related to the impact of the mental health initiatives.
- **Implementation Partners** (1): This chapter lists the partners involved in implementing the rural mental health program.
- **Join our mailing list** (2): This chapter invites readers to join the mailing list and support the initiative.

### hi-stress

- **तनाव** (3): यह अध्याय तनाव के बारे में जानकारी और इसके प्रभावों को समझाता है।
- **तनाव के लक्षण** (2): यह अध्याय तनाव के लक्षणों और उनके पहचानने के तरीकों पर केंद्रित है।
- **तनाव प्रबंधन के उपाय** (3): यह अध्याय तनाव को नियंत्रित करने के विभिन्न तरीकों पर चर्चा करता है।
- **तनाव और चिंता** (1): यह अध्याय तनाव और चिंता के बीच के अंतर को स्पष्ट करता है।

### hi-helpline

- **हेल्पलाइन** (10): यह अध्याय विभिन्न मानसिक स्वास्थ्य हेल्पलाइनों की जानकारी प्रदान करता है।
- **अस्वीकरण** (4): यह अध्याय हेल्पलाइन नंबरों के उपयोग और उनकी विश्वसनीयता के बारे में जानकारी देता है।
- **संकटकालीन हस्तक्षेप** (3): यह अध्याय मानसिक पीड़ा और आत्महत्या के विचार रखने वालों के लिए संकटकालीन हस्तक्षेप केंद्रों की जानकारी देता है।
- **मानसिक स्वास्थ्य सेवाएं** (3): यह अध्याय मानसिक स्वास्थ्य सेवाओं और उनके उद्देश्यों के बारे में जानकारी प्रदान करता है।

### hi-foundation

- **फाउंडेशन के बारे में** (2): यह अध्याय लिवलवलाफ फाउंडेशन की स्थापना और इसके उद्देश्यों पर केंद्रित है।
- **टीम से मिलें** (11): यह अध्याय लिवलवलाफ फाउंडेशन की टीम के सदस्यों और उनके कार्यों का परिचय देता है।
- **डोनर और वालंटियर्स** (3): यह अध्याय फाउंडेशन के डोनर्स और वालंटियर्स की सूची प्रस्तुत करता है।
- **प्रशंसा पत्र** (2): यह अध्याय फाउंडेशन के कार्यक्रमों की सफलता और उनके प्रभाव पर प्रशंसा पत्रों को साझा करता है।
- **मानसिक स्वास्थ्य जागरूकता** (1): यह अध्याय मानसिक स्वास्थ्य जागरूकता और लिवलवलाफ फाउंडेशन के योगदान पर चर्चा करता है।
- **हमारे मेलिंग सूची में शामिल हों** (1): यह अध्याय फाउंडेशन के साथ जुड़ने और दान करने के अवसरों पर जानकारी देता है।

### pdf-headed-clinic

- **About us** (1): This chapter provides an overview of the Sunrise Mind Clinic and its services.
- **Therapists** (1): This chapter introduces the therapists and their specializations at the clinic.
- **Services and fees** (2): This chapter outlines the services offered and their associated fees.
- **Booking a session** (1): This chapter explains how to book a session and what to expect during the first visit.
- **Cancellation and refunds** (2): This chapter details the cancellation policies and refund procedures.
- **Teenagers and consent** (1): This chapter discusses the consent requirements for teenage clients.
- **Confidentiality and privacy** (1): This chapter covers the confidentiality policies regarding therapy sessions.
- **Workshops and location** (2): This chapter describes the workshops offered and provides location details.
- **Emergencies and crisis** (1): This chapter provides information on emergency contacts and mental health support.

### pdf-noheadings-flood

- **Relief Efforts in Darbhanga** (2): This chapter covers the relief camps and services provided for flood-affected families in Darbhanga.
- **Donations and Support** (1): This chapter provides information on how to donate and the eligibility for tax deductions.

### pdf-planted-pii

- **Introduction to Akshar Literacy Foundation** (1): This chapter provides an overview of the Akshar Literacy Foundation and its purpose.
- **Class Structure and Attendance** (1): This chapter outlines the class schedule, attendance recording, and volunteer commitments.
- **Child Safety and Conduct** (1): This chapter covers important guidelines for ensuring child safety and appropriate conduct.
- **Administrative Details** (1): This chapter includes information on rota, assignments, and contact details for staff.

