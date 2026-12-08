// Published CSVs of the Sheet's tabs (Sheet1 = Intuition, Programs, Settings).
export const PROGRAMS_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vRUHPBTBw4UCXldx4UzmGErADMedUjASSt1GjwsZkVmPo2v27cVYbdQ8TIWJ5rRRclOpIILnHfaU5N8/pub?gid=684797983&single=true&output=csv';
export const SETTINGS_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vRUHPBTBw4UCXldx4UzmGErADMedUjASSt1GjwsZkVmPo2v27cVYbdQ8TIWJ5rRRclOpIILnHfaU5N8/pub?gid=2085229866&single=true&output=csv';
export const INTUITION_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vRUHPBTBw4UCXldx4UzmGErADMedUjASSt1GjwsZkVmPo2v27cVYbdQ8TIWJ5rRRclOpIILnHfaU5N8/pub?gid=0&single=true&output=csv';

export const SAVE_URL =
  'https://script.google.com/macros/s/AKfycbz8cmJhdrFcrffhQ5iJXnjgzvx0vYq0dGbmMndKkW42CV8cs80x3sk6Q8_lIYwn-dnNLw/exec';

// Relative, so it works on karanrohera.com and on the karanrohera.pages.dev copy alike.
export const IP_BASE = '/aol/ip';
export const FALLBACK_PHONES = ['9716030423', '9818734540'];
export const PLACE = 'Rohini, Delhi';
export const INTEREST_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSettZZAp591-hmZ8Rla_x3yvCHdsF0qbs5jCvMNo8FazpaINQ/viewform';
// The form's "Which program?" question and its choices, word for word as on the form.
export const INTEREST_ENTRY = 'entry.1369917823';
export const INTEREST_CHOICES = {
  ip: 'Intuition Process',
  hp: 'Happiness Program',
  sahaj: 'Sahaj Samadhi Meditation',
  youth: 'Youth',
};

export const PROGRAM_ORDER = ['hp', 'sahaj', 'youth'];

export const PROGRAMS = {
  hp: {
    key: 'hp',
    path: '/aol/hp/',
    name: 'Happiness Program',
    forLine: 'Offline · for adults, 18+',
    coverFor: 'Adults, 18+',
    doLine: 'Sudarshan Kriya breathing, meditation, gentle yoga',
    takeaways: [
      'Relax deeper with meditation, yoga and breathwork',
      'Boost energy levels',
      'Improve quality of sleep',
      'Weekly reconnect',
      'Less stress and anxiety',
    ],
    healthNote: 'If you have asthma, high blood pressure, a heart condition or back pain, please tell the teacher before the program.',
    interest: false,
    allLink: 'All Happiness Programs',
  },
  sahaj: {
    key: 'sahaj',
    path: '/aol/sahaj/',
    name: 'Sahaj Samadhi Meditation',
    forLine: 'Offline · for adults, 18+',
    coverFor: 'Adults, 18+',
    takeaways: [
      'Calms the mind',
      'Overcome stress',
      'Connects within',
      'Reduces anxiety',
      'Increases energy',
    ],
    interest: false,
    allLink: 'All Sahaj Samadhi programs',
  },
  youth: {
    key: 'youth',
    path: '/aol/youth/',
    name: 'YES!+ / HPY',
    fullName: 'Happiness Program for Youth',
    forLine: 'College students and youth, 18–30',
    coverFor: 'Happiness Program for Youth · college students and youth, 18–30',
    doLine: 'Breathwork, meditation, discussions, group activities',
    takeaways: [
      'Tools to handle stress and pressure',
      'More energy and focus',
      'Confidence and clarity',
      'Time with like-minded young people',
    ],
    interest: true,
    allLink: 'All YES!+ / HPY programs',
  },
};
