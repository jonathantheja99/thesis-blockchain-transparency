// A pool of realistic Indonesian mock recipients used for demo registrations, so the
// dashboard never shows placeholder names like "Penerima 1". Each has a plausible 16-digit
// NIK (national ID) and a varied, realistic aid amount (Rp 600.000–24.000.000). Fictional.

export interface MockRecipient {
  name: string;
  nik: string;
  amount: number; // aid amount in Rupiah
}

export const MOCK_RECIPIENTS: MockRecipient[] = [
  { name: "Budi Santoso", nik: "3174012509870001", amount: 1_200_000 },
  { name: "Siti Aminah", nik: "3201044411920002", amount: 600_000 },
  { name: "Joko Prasetyo", nik: "3374071203850003", amount: 2_400_000 },
  { name: "Dewi Lestari", nik: "3273065507910004", amount: 900_000 },
  { name: "Agus Salim", nik: "3578011809880005", amount: 3_000_000 },
  { name: "Rina Marlina", nik: "3275026612930006", amount: 1_800_000 },
  { name: "Ahmad Fauzi", nik: "3216030105860007", amount: 750_000 },
  { name: "Nur Halimah", nik: "3471045003950008", amount: 600_000 },
  { name: "Eko Prasetyo", nik: "3372091502840009", amount: 4_500_000 },
  { name: "Ayu Kartika", nik: "5171062208960010", amount: 1_500_000 },
  { name: "Bambang Suryanto", nik: "3325112711820011", amount: 6_000_000 },
  { name: "Sri Wahyuni", nik: "3404056401900012", amount: 900_000 },
  { name: "Hendra Gunawan", nik: "3673021009890013", amount: 2_400_000 },
  { name: "Putri Handayani", nik: "3276037012940014", amount: 1_200_000 },
  { name: "Rizki Ramadhan", nik: "3175081406930015", amount: 9_000_000 },
  { name: "Maya Sari", nik: "1671054209950016", amount: 800_000 },
  { name: "Dedi Kurniawan", nik: "3603171708870017", amount: 12_000_000 },
  { name: "Lestari Ningsih", nik: "3374126305920018", amount: 1_500_000 },
  { name: "Fajar Nugroho", nik: "3471070302880019", amount: 3_600_000 },
  { name: "Indah Permata", nik: "3273095811960020", amount: 2_000_000 },
  { name: "Slamet Riyadi", nik: "3372012404830021", amount: 24_000_000 },
  { name: "Yuni Astuti", nik: "3578096707940022", amount: 700_000 },
  { name: "Teguh Wibowo", nik: "3174031511850023", amount: 5_000_000 },
  { name: "Cahaya Melati", nik: "5103014806970024", amount: 1_800_000 },
];

export function mockRecipient(i: number): MockRecipient {
  return MOCK_RECIPIENTS[i % MOCK_RECIPIENTS.length];
}
