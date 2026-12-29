create table users (
    id uuid primary key,
    email varchar(254) not null unique check (email = lower(email)),
    name varchar(80) not null,
    password_hash varchar(128) not null,
    verified boolean not null default false,
    zone varchar(64) not null,
    session_version bigint not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create table preferences (
    owner_id uuid primary key references users on delete cascade,
    theme varchar(10) not null default 'dark' check (theme in ('dark','light')),
    widgets text[] not null default '{}',
    notifications boolean not null default true,
    updated_at timestamptz not null default now()
);
create table workspaces (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null unique references users on delete cascade,
    title varchar(80) not null,
    created_at timestamptz not null default now()
);
create table workspace_members (
    workspace_id uuid not null references workspaces on delete cascade,
    user_id uuid not null references users on delete cascade,
    role varchar(12) not null check (role in ('OWNER','MEMBER')),
    created_at timestamptz not null default now(),
    primary key (workspace_id, user_id)
);
create index by_member on workspace_members(user_id);
create table challenges (
    owner_id uuid not null references users on delete cascade,
    purpose varchar(10) not null check(purpose in ('verify','reset')),
    digest bytea not null unique,
    expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    primary key (owner_id,purpose)
);
create table identity_audit (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid references users on delete set null,
    event varchar(32) not null,
    created_at timestamptz not null default now()
);
create index identity_audit_owner on identity_audit(owner_id,created_at desc);
