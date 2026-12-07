-- NIKDHARA V2.0 — Private Travel Groups, Shared Expenses, Safety Contacts & Admin Audit

CREATE TABLE IF NOT EXISTS travel_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  destinations TEXT[] DEFAULT ARRAY[]::TEXT[],
  start_date DATE,
  end_date DATE,
  invite_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS travel_group_members (
  group_id UUID NOT NULL REFERENCES travel_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('Owner', 'Admin', 'Editor', 'Member', 'Viewer')),
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS travel_group_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES travel_groups(id) ON DELETE CASCADE,
  paid_by UUID NOT NULL REFERENCES auth.users(id),
  title TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  split_between UUID[] NOT NULL,
  is_settled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE travel_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE travel_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE travel_group_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Only group members can view their groups"
  ON travel_groups FOR SELECT
  USING (
    auth.uid() = owner_id OR EXISTS (
      SELECT 1 FROM travel_group_members m WHERE m.group_id = id AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "Only owners can modify groups"
  ON travel_groups FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Members can view group membership"
  ON travel_group_members FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM travel_group_members m WHERE m.group_id = group_id AND m.user_id = auth.uid())
  );

CREATE POLICY "Members can view and add group expenses"
  ON travel_group_expenses FOR ALL
  USING (
    EXISTS (SELECT 1 FROM travel_group_members m WHERE m.group_id = group_id AND m.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM travel_group_members m WHERE m.group_id = group_id AND m.user_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS safety_trusted_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  relation TEXT,
  share_live_location BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE safety_trusted_contacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own trusted contacts"
  ON safety_trusted_contacts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
