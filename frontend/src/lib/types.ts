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
  reply_to_id?: string | null;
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
  last_read_message_id?: string | null;
  unread_count: number;
  created_at?: string;
}

export interface GroupMember {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  role: "admin" | "member";
  last_read_message_id?: string | null;
  is_muted: boolean;
  joined_at: string;
}

export interface Group {
  id: string;
  name: string;
  avatar_url?: string | null;
  description?: string | null;
  created_by?: string | null;
  last_message?: Message | null;
  last_message_at?: string | null;
  unread_count: number;
  member_count: number;
  created_at?: string;
}

export interface GroupDetail extends Group {
  members: GroupMember[];
}

export interface Presence {
  user_id: string;
  status: "online" | "offline";
  last_seen?: string | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  reference_type?: string | null;
  reference_id?: string | null;
  is_read: boolean;
  created_at: string;
}

export type ActiveChat = {
  type: "direct" | "group";
  id: string;
  title: string;
  subtitle?: string;
  otherUserId?: string;
  memberCount?: number;
};

export type ConnectionState = "connected" | "connecting" | "disconnected";
