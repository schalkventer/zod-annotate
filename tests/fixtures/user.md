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
z.string()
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
