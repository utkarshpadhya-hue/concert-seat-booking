// Sample data. Artists and shows are fictional; venues are real Indian venues.
// All prices are in PAISE (rupees x 100): 750000 = Rs 7,500.

export const demoUsers = [
  { fullName: 'Demo User', email: 'demo@example.com' },
  { fullName: 'Priya Sharma', email: 'priya.sharma@example.com' },
];
export const DEMO_PASSWORD = 'Password@123'; // demo accounts only

// Every concert gets 10 VIP + 20 PREMIUM + 30 GENERAL = 60 seats.
export const SEAT_LAYOUT = [
  { section: 'VIP', prefix: 'VIP', count: 10 },
  { section: 'PREMIUM', prefix: 'PRM', count: 20 },
  { section: 'GENERAL', prefix: 'GEN', count: 30 },
];

export const concerts = [
  {
    artist_name: 'Aarav Sen',
    concert_title: 'Midnight Ragas Live',
    description: 'An evening of reimagined classical ragas with live sitar, tabla and electronic textures.',
    venue: 'NSCI Dome',
    city: 'Mumbai',
    concert_date: '2027-02-13',
    concert_time: '19:30',
    banner_image: '/images/banners/midnight-ragas.jpg',
    prices: { VIP: 1200000, PREMIUM: 650000, GENERAL: 250000 },
  },
  {
    artist_name: 'The Monsoon Project',
    concert_title: 'Rainfall Tour 2027',
    description: 'Indie rock band from Pune performing their full debut album plus new, unreleased songs.',
    venue: 'Palace Grounds',
    city: 'Bengaluru',
    concert_date: '2027-02-27',
    concert_time: '18:00',
    banner_image: '/images/banners/rainfall-tour.jpg',
    prices: { VIP: 950000, PREMIUM: 500000, GENERAL: 180000 },
  },
  {
    artist_name: 'Neon Sitar Collective',
    concert_title: 'Electric Strings',
    description: 'Fusion ensemble blending sitar, bass guitar and synth in a two-hour immersive show.',
    venue: 'Jawaharlal Nehru Stadium',
    city: 'Delhi',
    concert_date: '2027-03-12',
    concert_time: '19:00',
    banner_image: '/images/banners/electric-strings.jpg',
    prices: { VIP: 1000000, PREMIUM: 550000, GENERAL: 200000 },
  },
  {
    artist_name: 'Kavya Iyer Quartet',
    concert_title: 'Carnatic Jazz Nights',
    description: 'A jazz quartet in conversation with Carnatic tradition, led by vocalist Kavya Iyer.',
    venue: 'Nehru Indoor Stadium',
    city: 'Chennai',
    concert_date: '2027-03-20',
    concert_time: '18:30',
    banner_image: '/images/banners/carnatic-jazz.jpg',
    prices: { VIP: 800000, PREMIUM: 450000, GENERAL: 150000 },
  },
  {
    artist_name: 'DJ Kairo',
    concert_title: 'Skyline Electronic Festival',
    description: 'Headline electronic set with laser visuals, a full-length light show and two opening acts.',
    venue: 'EKA Arena by TransStadia',
    city: 'Ahmedabad',
    concert_date: '2027-04-03',
    concert_time: '20:00',
    banner_image: '/images/banners/skyline-electronic.jpg',
    prices: { VIP: 1500000, PREMIUM: 800000, GENERAL: 300000 },
  },
  {
    artist_name: 'Ritu & The Wanderers',
    concert_title: 'Folk Roots Unplugged',
    description: 'Acoustic folk and Sufi evening with stories from the road, set in an intimate hall.',
    venue: 'HITEX Exhibition Centre',
    city: 'Hyderabad',
    concert_date: '2027-04-17',
    concert_time: '17:30',
    banner_image: '/images/banners/folk-roots.jpg',
    prices: { VIP: 700000, PREMIUM: 400000, GENERAL: 120000 },
  },
];
