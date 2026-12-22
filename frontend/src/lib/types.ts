export interface User {
  id: string;
  username: string;
  email?: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string | null;
  last_seen_at?: string | null;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  user: User;
}

export interface Message {
  id: string;
  chat_type: "direct" | "group";
  chat_id: string;
  sender_id: string;
  client_message_id: string;
  type: string;
  content: string;
  status: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  created_at: string;
}

export interface DirectChat {
  id: string;
  participant: User;
  last_message?: Message | null;
  last_message_at?: string | null;
  unread_count: number;
}

export interface Group {
  id: string;
  name: string;
  description?: string | null;
  last_message?: Message | null;
  last_message_at?: string | null;
  unread_count: number;
  member_count: number;
}

export interface Presence {
  user_id: string;
  status: "online" | "offline";
  last_seen?: string | null;
}

export type ActiveChat = {
  type: "direct" | "group";
  id: string;
  title: string;
  otherUserId?: string;
};
