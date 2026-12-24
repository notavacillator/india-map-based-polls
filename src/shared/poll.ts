// code, name, column, row on the tile map
export const STATES = `LA Ladakh 2 0|JK Jammu_&_Kashmir 1 0|PB Punjab 1 1|CH Chandigarh 2 1|HP Himachal_Pradesh 3 1|HR Haryana 1 2|DL Delhi 2 2|UK Uttarakhand 3 2|AR Arunachal_Pradesh 8 2|RJ Rajasthan 1 3|UP Uttar_Pradesh 2 3|BR Bihar 3 3|SK Sikkim 5 3|AS Assam 7 3|NL Nagaland 8 3|GJ Gujarat 0 4|MP Madhya_Pradesh 2 4|CG Chhattisgarh 3 4|JH Jharkhand 4 4|WB West_Bengal 5 4|ML Meghalaya 6 4|TR Tripura 7 4|MN Manipur 8 4|MZ Mizoram 8 5|DH Dadra_&_Nagar_Haveli_and_Daman_&_Diu 0 5|MH Maharashtra 1 5|TS Telangana 2 5|OD Odisha 3 5|GA Goa 1 6|KA Karnataka 2 6|AP Andhra_Pradesh 3 6|LD Lakshadweep 0 7|KL Kerala 2 7|TN Tamil_Nadu 3 7|PY Puducherry 4 7|AN Andaman_&_Nicobar 7 7`
  .split('|')
  .map((s) => {
    const [code = '', name = '', x, y] = s.split(' ');
    return { code, name: name.replaceAll('_', ' '), x: Number(x), y: Number(y) };
  });

export const MIN_VOTES = 1;
export const isState = (c: unknown) => STATES.some((s) => s.code === c);

export type Poll = { question: string; options: string[]; endsAt?: number; colors?: string[]; starter?: boolean };
export const SWATCHES = ['#2f8fd6','#c08a0e','#c44fa8','#2e9068','#b4550f','#d3c545','#7b5cd6','#d64550','#1aa5a5','#7a9a2e','#e07a9c','#8a8f9c'];
export const DURATIONS = { '12h': 12, '1d': 24, '3d': 72, '1w': 168 };
export type PollView = Poll & {
  counts: Record<string, number[]>;
  home: string | null;
  voted: number | null;
  loggedIn: boolean;
  canRevote: boolean;
};

/** Leading option index, 'tie', or null when there are too few votes. */
export function leader(v: number[] = [], min = MIN_VOTES): number | 'tie' | null {
  const total = v.reduce((a, b) => a + b, 0);
  if (total === 0 || total < min) return null;
  const top = Math.max(...v);
  return v.filter((n) => n === top).length > 1 ? 'tie' : v.indexOf(top);
}
