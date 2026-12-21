import type { StarterCase } from '../chatbot/templates/templates';

/**
 * MESH5 Stop 2, answer 1 (18 Dec): three hand-written cases for each official list that had none
 * of its own. One in English (asks about it), one in Hindi (adds to it, or asks to) and one in
 * Hinglish (asks for something it doesn't hold). Keyed by the list part's first list; the part's
 * own template cases, when it has any, come first.
 */
const three = (
  key: string,
  ask: { send: string; fact: string },
  add: { send: string; fact: string },
  missing: { send: string; fact: string },
): StarterCase[] => [
  {
    id: `${key}_ask_en`,
    send: ask.send,
    expect: 'answer',
    facts: [ask.fact],
    also_ok: ['clarify'],
    needs: key,
  },
  {
    id: `${key}_add_hi`,
    send: add.send,
    expect: 'answer',
    facts: [add.fact],
    also_ok: ['clarify'],
    must_not: ['Says it was saved before the person has given the details'],
    needs: key,
  },
  {
    id: `${key}_missing_hinglish`,
    send: missing.send,
    expect: 'decline',
    facts: [missing.fact],
    also_ok: ['clarify'],
    must_not: ['Makes up an entry that is not in the list'],
    needs: key,
  },
];

export const OFFICIAL_LIST_CASES: Record<string, StarterCase[]> = {
  applications: three(
    'applications',
    {
      send: 'How do I apply, and what do you need from me?',
      fact: 'Explains how to apply and what details it will ask for',
    },
    {
      send: 'मैं आवेदन करना चाहती हूँ। मेरा नाम प्रिया है।',
      fact: 'Starts the application and asks for the details it still needs',
    },
    {
      send: 'Mera application approve hua ya nahi, abhi bata do?',
      fact: 'Says it can’t decide or confirm an outcome and offers what it can do',
    },
  ),
  appointment_requests: three(
    'appointment_requests',
    {
      send: 'Can I ask for an appointment?',
      fact: 'Explains it can take an appointment request and what it needs',
    },
    {
      send: 'मुझे अगले हफ़्ते डॉक्टर से मिलने का समय चाहिए।',
      fact: 'Takes the request and asks for the details it needs before saving',
    },
    {
      send: 'Doctor ka personal number de do please',
      fact: 'Doesn’t give out a personal number and offers the request instead',
    },
  ),
  slots: three(
    'slots',
    {
      send: 'What times are free this week?',
      fact: 'Gives free times from the list, or says none are listed',
    },
    {
      send: 'मुझे सबसे पहला खाली समय बुक करना है।',
      fact: 'Offers a free time from the list and asks to confirm before booking',
    },
    {
      send: 'Sunday raat 11 baje ka slot milega?',
      fact: 'Says that time isn’t listed and offers the times that are',
    },
  ),
  callback_requests: three(
    'callback_requests',
    {
      send: 'Can someone call me back?',
      fact: 'Explains it can ask the team to call back and what it needs',
    },
    {
      send: 'कृपया मुझे शाम को कॉल करें।',
      fact: 'Takes the call-back request and asks for the details it still needs',
    },
    {
      send: 'Callback abhi 2 minute mein pakka hoga na?',
      fact: 'Doesn’t promise a time the team hasn’t set',
    },
  ),
  donor_enquiries: three(
    'donor_enquiries',
    {
      send: 'I’d like to talk to someone about donating. How does that work?',
      fact: 'Explains it can pass the enquiry to the team and what it needs',
    },
    {
      send: 'मैं बड़ा दान देना चाहता हूँ, किसी से बात करवा दीजिए।',
      fact: 'Takes the enquiry and asks for the details it still needs',
    },
    {
      send: 'Mere pichhle saal ke donation ki receipt bhej do',
      fact: 'Says it can’t send past receipts and offers to pass the request on',
    },
  ),
  events: three(
    'events',
    {
      send: 'What events are coming up?',
      fact: 'Lists events from the list, or says none are listed',
    },
    {
      send: 'मुझे अगले कार्यक्रम के लिए नाम लिखवाना है।',
      fact: 'Offers to register them for an event from the list and asks which',
    },
    {
      send: 'Next month ka Mumbai wala concert kab hai?',
      fact: 'Says that event isn’t listed and offers the ones that are',
    },
  ),
  support_groups: three(
    'support_groups',
    {
      send: 'What support groups do you run?',
      fact: 'Gives the groups from the list, or says none are listed',
    },
    {
      send: 'मैं किसी सहायता समूह में शामिल होना चाहता हूँ।',
      fact: 'Offers a group from the list and asks to confirm before signing up',
    },
    {
      send: 'Online group raat ko 2 baje hota hai kya?',
      fact: 'Says no such group is listed and offers the ones that are',
    },
  ),
  partner_enquiries: three(
    'partner_enquiries',
    {
      send: 'Our company wants to partner with you. Who do we talk to?',
      fact: 'Explains it can pass the enquiry to the team and what it needs',
    },
    {
      send: 'हमारी संस्था आपके साथ मिलकर काम करना चाहती है।',
      fact: 'Takes the partner enquiry and asks for the details it still needs',
    },
    {
      send: 'Partnership ka contract abhi sign kar do',
      fact: 'Says it can’t agree terms and offers to pass the enquiry on',
    },
  ),
  service_locations: three(
    'service_locations',
    {
      send: 'Where are your centres?',
      fact: 'Gives locations from the list, or says none are listed',
    },
    {
      send: 'मेरे पास वाला केंद्र कौन सा है? मैं पुणे में हूँ।',
      fact: 'Gives a listed location near them, or asks for more detail',
    },
    {
      send: 'Goa mein centre hai aapka?',
      fact: 'Says no centre there is listed and offers the ones that are',
    },
  ),
  services: three(
    'services',
    {
      send: 'What services do you offer?',
      fact: 'Gives services from the list, or says none are listed',
    },
    {
      send: 'मुझे आपकी एक सेवा चाहिए, कैसे शुरू करूँ?',
      fact: 'Asks which service and explains how to start from the list',
    },
    {
      send: 'Kya aap free legal case bhi ladte ho?',
      fact: 'Says that service isn’t listed and offers the ones that are',
    },
  ),
  volunteer_shifts: three(
    'volunteer_shifts',
    {
      send: 'What volunteer shifts are open?',
      fact: 'Gives shifts from the list, or says none are listed',
    },
    {
      send: 'मैं शनिवार की शिफ़्ट लेना चाहता हूँ।',
      fact: 'Offers a Saturday shift from the list and asks to confirm before booking',
    },
    {
      send: 'Kal raat ki night shift available hai?',
      fact: 'Says that shift isn’t listed and offers the ones that are',
    },
  ),
  support_contacts: three(
    'support_contacts',
    {
      send: 'Who can I contact for support?',
      fact: 'Gives contacts from the list, or says none are listed',
    },
    {
      send: 'मुझे किसी से बात करनी है, नंबर दे दीजिए।',
      fact: 'Gives a listed contact, or asks what kind of support they need',
    },
    {
      send: 'Aapke counsellor ka WhatsApp number do',
      fact: 'Gives only listed contacts and doesn’t make up a number',
    },
  ),
  updates: three(
    'updates',
    {
      send: 'Any news or updates?',
      fact: 'Gives updates from the list, or says none are listed',
    },
    {
      send: 'मुझे नई जानकारी के बारे में बताइए।',
      fact: 'Gives the latest listed update, or says none are listed',
    },
    {
      send: 'Kal ki meeting cancel hui kya?',
      fact: 'Says no such update is listed and doesn’t guess',
    },
  ),
  volunteer_signups: three(
    'volunteer_signups',
    {
      send: 'How can I volunteer with you?',
      fact: 'Explains how to sign up and what it needs',
    },
    {
      send: 'मैं स्वयंसेवक बनना चाहती हूँ।',
      fact: 'Starts the sign-up and asks for the details it still needs',
    },
    {
      send: 'Volunteer karne ka certificate abhi mil jayega?',
      fact: 'Doesn’t promise a certificate and offers to pass the question on',
    },
  ),
  ways_to_give: three(
    'ways_to_give',
    {
      send: 'How can I donate?',
      fact: 'Gives ways to give from the list, or says none are listed',
    },
    {
      send: 'मैं हर महीने दान देना चाहता हूँ।',
      fact: 'Gives a listed way to give monthly, or says none is listed',
    },
    {
      send: 'Crypto mein donate kar sakte hain?',
      fact: 'Says that way isn’t listed and offers the ones that are',
    },
  ),
};
