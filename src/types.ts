export type Language = 'bn' | 'en';

export type ActiveModal = 
  | null 
  | 'forgot_password' 
  | 'register' 
  | 'about' 
  | 'rules' 
  | 'calculator' 
  | 'contact';

export interface SomitiSettings {
  logoUrl: string;
  somitiNameBn: string;
  somitiNameEn: string;
  backendApiUrl: string;
}
