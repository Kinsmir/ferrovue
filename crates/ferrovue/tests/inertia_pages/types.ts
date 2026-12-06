export interface User {
  name: string;
}

export interface SharedProps {
  appName: string;
  auth: User | null;
}
