---
title: User
sidebar_position: 2
---

# User

- [Structure](#structure)
  - [ID](#id)
  - [Segment](#segment)
  - [Profile](#profile)
    - [Name](#name)
    - [Email](#email)
    - [Age](#age)
    - [Address](#address)
      - [City](#city)
      - [Country](#country)
- [Variants](#variants)
  - [Email only](#email-only)

## Structure

`user`

A person using the app

### ID

`user.id`

The unique identifier for the user

```ts
z.enum([
  'f0cbb3e5-7ca2-46c1-b272-a9343ad52106',
  'f3cfebeb-a9d4-4be4-9ca8-93a47bebbc0d',
  '86ac8923-a838-4b53-bd93-399f280d7bb1',
  'f760e502-55d9-47ea-8251-6e61e051776a',
  '34423fd6-b402-48ab-b659-c926a6ca23a4',
  '678459bb-8d2e-4eb3-9b28-e1a24540bfa2',
  // +14 more...
])
```

### Segment

`user.segment`

```ts
z.enum([
  'ex5y6',
  '8r6ph',
  'z2aqp',
  'mlwg9',
  'pcg2p',
  '88ftz',
  // +6 more...
])
```

### Profile

`user.profile`

The profile information of the user

#### Name

`user.profile.name`

```ts
z.string()
```

#### Email

`user.profile.email`

```ts
z.email()
```

#### Age

`user.profile.age`

```ts
z.number().int()
```

#### Address

`user.profile.address`

##### City

`user.profile.address.city`

```ts
z.string()
```

##### Country

`user.profile.address.country`

```ts
z.string()
```

## Variants

### Email only

Just enough to contact the user

Overrides:

#### Email

`user.profile.email`

This is the only value that is required

```ts
z.email()
```
