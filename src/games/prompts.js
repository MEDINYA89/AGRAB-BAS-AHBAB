'use strict';

// Bilingual Would You Rather & Icebreaker prompts (English + Arabic)
const WOULD_YOU_RATHER = [
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تعيش بدون إنترنت سنة كاملة مقابل مليون دولار',
    optionB: 'تبقى حياتك كما هي بدون المال',
    optionAEn: 'Live without the internet for 1 year for $1,000,000',
    optionBEn: 'Keep your life as it is without the money'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تمتلك القدرة على قراءة أفكار الناس',
    optionB: 'تمتلك القدرة على السفر عبر الزمن',
    optionAEn: 'Be able to read minds',
    optionBEn: 'Be able to travel through time'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تعيش في مدينة صاخبة لا تنام أبداً',
    optionB: 'تعيش في كوخ هادئ وسط الجبال والطبيعة',
    optionAEn: 'Live in a vibrant city that never sleeps',
    optionBEn: 'Live in a quiet cabin in the mountains'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تتقن جميع لغات العالم فوراً',
    optionB: 'تتقن جميع المهارات البرمجية والعلمية فوراً',
    optionAEn: 'Instantly speak every language fluently',
    optionBEn: 'Instantly master every science & coding skill'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تأكل نفس وجبتك المفضلة كل يوم',
    optionB: 'تجرب كل يوم أكلة جديدة عشوائية لا تعرفها',
    optionAEn: 'Eat your favorite meal every single day',
    optionBEn: 'Try a random new dish you never had every day'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تسافر حول العالم مجاناً لكن وحدك دائماً',
    optionB: 'تسافر لثلاث دول فقط مع أقرب أصدقائك',
    optionAEn: 'Travel the whole world free, always solo',
    optionBEn: 'Visit only 3 countries, with your closest friends'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تكون مشهوراً جداً لكن بدون خصوصية',
    optionB: 'تكون ثرياً جداً لكن لا أحد يعرف اسمك',
    optionAEn: 'Be world-famous with zero privacy',
    optionBEn: 'Be very wealthy while completely anonymous'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تعيش في فصل الشتاء طوال السنة',
    optionB: 'تعيش في فصل الصيف طوال السنة',
    optionAEn: 'Have winter all year round',
    optionBEn: 'Have summer all year round'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تعود بالزمن لتصحيح قرار واحد مهم',
    optionB: 'تأخذ 100 ألف دولار الآن وتكمل حياتك',
    optionAEn: 'Go back in time to fix one big decision',
    optionBEn: 'Take $100,000 today and move forward'
  },
  {
    prompt: 'لو خيروك:',
    promptEn: 'Would you rather:',
    optionA: 'تعمل 3 أيام بالأسبوع براتب متوسط',
    optionB: 'تعمل 6 أيام بالأسبوع براتب مضاعف 3 مرات',
    optionAEn: 'Work 3 days a week for an average salary',
    optionBEn: 'Work 6 days a week for 3x the salary'
  }
];

const ICEBREAKERS = [
  {
    ar: 'ما هو أكثر شيء غير متوقع أو لطيف حدث معك هذا الأسبوع؟',
    en: 'What is the most unexpected or nicest thing that happened to you this week?'
  },
  {
    ar: 'لو أتيحت لك تذكرة سفر مجانية الآن لأي مكان في العالم، أين ستتجه فوراً؟',
    en: 'If you got a free flight to anywhere in the world right now, where would you go?'
  },
  {
    ar: 'ما هو الفيلم أو المسلسل الذي يمكنك مشاهدته 5 مرات دون أن تمل منه؟',
    en: 'What movie or show could you rewatch 5 times without ever getting bored?'
  },
  {
    ar: 'لو كنت ستؤلف كتاباً عن حياتك حتى الآن، ماذا سيكون عنوانه؟',
    en: 'If you wrote a book about your life so far, what would the title be?'
  },
  {
    ar: 'ما هي المهارة الغريبة أو الموهبة الصغيرة التي تجيدها ولا يعرفها كثيرون عنك؟',
    en: 'What is a fun talent or random skill you have that most people do not know about?'
  },
  {
    ar: 'هل أنت من محبي القهوة أم الشاي، وما هو أفضل وقت في يومك؟',
    en: 'Coffee or tea person — and what is your favorite time of the day?'
  },
  {
    ar: 'لو استطعت تناول العشاء مع أي شخصية تاريخية، من ستختار ولماذا؟',
    en: 'If you could have dinner with any historical figure, who would you pick and why?'
  },
  {
    ar: 'ما هي النصيحة التي سمعتها مرة وما زالت عالقة في ذهنك حتى اليوم؟',
    en: 'What is one piece of advice you heard once and never forgot?'
  },
  {
    ar: 'ما أكثر شيء تتمنى لو تعلمته قبل 5 سنوات؟',
    en: 'What is one thing you wish you had learned 5 years ago?'
  },
  {
    ar: 'ما هي الأغنية التي تتحسن نفسيتك فوراً عند سماعها؟',
    en: 'What song instantly puts you in a better mood?'
  },
  {
    ar: 'ما هو أفضل مطعم أو أكلة شعبية في بلدك تنصح أي زائر بتجربتها؟',
    en: 'What is the #1 local dish from your country every visitor must try?'
  },
  {
    ar: 'لو كان لديك زر إيقاف مؤقت للزمن لمدة ساعة يومياً، كيف ستستغلها؟',
    en: 'If you could pause time for 1 hour every day, how would you spend it?'
  }
];

module.exports = {
  WOULD_YOU_RATHER,
  ICEBREAKERS
};
