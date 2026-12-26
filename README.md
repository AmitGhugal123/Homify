# Homify

**Discover, manage, and review property listings.**

[![Node.js 22](https://img.shields.io/badge/Node.js-22.x-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express 5](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![EJS](https://img.shields.io/badge/Views-EJS-B4CA65)](https://ejs.co/)
[![Bootstrap 5](https://img.shields.io/badge/UI-Bootstrap_5-7952B3?logo=bootstrap&logoColor=white)](https://getbootstrap.com/)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/license/isc-license-txt/)

## Overview

Homify is a server-rendered property-listing application. Visitors can browse stays, search by location or keyword, compare prices and read reviews. Registered users can publish and manage their own listings, write reviews, and keep a persistent wishlist. It is a portfolio project for property discovery; it does not provide bookings or payments.

- **Live demo:** [homify-mtkz.onrender.com](https://homify-mtkz.onrender.com/) — the endpoint returned HTTP 503 during this repository check, so current availability is unconfirmed.
- **Source:** [github.com/AmitGhugal123/Homify](https://github.com/AmitGhugal123/Homify)

## Features

- Passport Local signup and login with MongoDB-backed sessions
- Listing creation, editing, deletion, ownership checks, and optional image upload
- Keyword search, nightly price filters, pagination, reviews, and ratings
- Persistent account wishlist and browser `localStorage` wishlist for guests
- Admin-only account overview
- Responsive EJS/Bootstrap pages with saved light and dark themes
- Joi form validation, CSRF protection, error pages, and a health endpoint

## Screenshots

Captured from the running application with isolated, synthetic listing data. The sample listing has no reviews or ratings.

| Homepage | Listings |
| --- | --- |
| ![Homify homepage](public/images/screenshots/home-desktop.jpg) | ![Property listings](public/images/screenshots/listings-desktop.jpg) |

| Listing details | Login |
| --- | --- |
| ![Property details and empty review state](public/images/screenshots/listing-detail-desktop.jpg) | ![Login form](public/images/screenshots/login-desktop.jpg) |

![Homepage in dark theme](public/images/screenshots/home-dark-desktop.jpg)

## Technology

| Area | Technologies |
| --- | --- |
| Frontend | EJS, ejs-mate, Bootstrap 5, CSS, browser JavaScript |
| Backend | Node.js 22, Express 5 |
| Database | MongoDB, Mongoose |
| Authentication | Passport Local, passport-local-mongoose, express-session, connect-mongo |
| Image storage | Cloudinary, Multer |
| Validation and security | Joi, Helmet, CSRF tokens, express-rate-limit |
| Testing | Node.js built-in test runner; isolated MongoDB integration checks |
| Deployment | Render configuration and Docker / Docker Compose |

## Architecture

Homify follows MVC. Express routes apply parsing, validation, and authorization before invoking controllers. Controllers use Mongoose models and render EJS pages or return JSON. Listing images are sent to Cloudinary after validation.

```mermaid
flowchart LR
    Browser --> Express
    Express --> Routes
    Routes --> Middleware
    Middleware --> Controllers
    Controllers --> Models
    Models --> MongoDB
    Controllers --> EJS
    Controllers --> Cloudinary
    EJS --> Browser
```

### Data model

- **User:** account credentials/profile, admin flag, and an array of Listing references for the wishlist.
- **Listing:** owner reference, listing details, image metadata, and an array of Review references.
- **Review:** rating and comment, with references to its author and parent listing.

```mermaid
erDiagram
    USER ||--o{ LISTING : owns
    USER ||--o{ REVIEW : writes
    LISTING ||--o{ REVIEW : contains
    USER }o--o{ LISTING : saves
```

The wishlist is stored on the User document; there is no separate wishlist collection.

## Project structure

```text
controllers/                 Request handlers
models/                      User, Listing, and Review schemas
routes/                      Listing, review, user, and wishlist routes
utils/                       Configuration, upload, search, and error helpers
public/
  css/                       Shared, page, shell, theme, and rating styles
  js/                        Theme, forms, and wishlist interactions
  images/screenshots/         Genuine local application screenshots
views/                       EJS pages, layouts, partials, and legal pages
tests/                       Unit and mocked workflow tests
scripts/                     Optional isolated MongoDB integration check
init/                        Explicitly guarded seed data and utility
app.js                       Express setup and server startup
middleware.js                Authentication, authorization, CSRF, and validation
schema.js                    Joi schemas
package.json                 Runtime metadata and npm scripts
render.yaml                  Render service configuration
Dockerfile                   Production container
docker-compose.yml            Application and local MongoDB services
```

## Local setup

Requirements: Node.js 22.x, npm, and a reachable MongoDB instance. Cloudinary credentials are needed to use image uploads.

```powershell
git clone https://github.com/AmitGhugal123/Homify.git
Set-Location Homify
npm ci
Copy-Item .env.example .env
```

Set the values in `.env`, ensure MongoDB is reachable, then run either:

```powershell
npm run dev
```

or:

```powershell
npm start
```

Open [http://localhost:8080](http://localhost:8080). Production starts with `npm start` and requires `NODE_ENV=production` plus the production environment variables below.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGO_URL` | Production; recommended locally | MongoDB connection string. Development otherwise defaults to local `homify_dev`. |
| `SESSION_SECRET` | Production | Unique random session secret, at least 32 characters. |
| `CLOUDINARY_CLOUD_NAME` | Production | Cloudinary account name. |
| `CLOUDINARY_KEY` | Production | Cloudinary API key. |
| `CLOUDINARY_SECRET` | Production | Cloudinary API secret. |
| `ADMIN_EMAIL` | Optional | Email allowlisted for admin access. |
| `NODE_ENV` | Hosting configuration | Set to `production` in production. |
| `PORT` | Optional | HTTP port; defaults to `8080`. |
| `MONGO_ROOT_USERNAME`, `MONGO_ROOT_PASSWORD` | Docker Compose only | Credentials for the local Compose MongoDB service. |

The guarded seed utility additionally requires `SEED_EMPTY_DATABASE=true` and a valid existing user ID in `SEED_OWNER_ID`; it refuses production and a non-empty listings collection.

Use `.env.example` for variable names and safe placeholders. Never commit `.env` or real credentials. For Compose, set `MONGO_URL` to use the `mongo` service and the configured local database credentials.

## Routes

| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| `GET` | `/` | Homepage | Public |
| `GET` | `/listings` | Search, filter, and browse listings | Public |
| `GET` | `/listings/new` | Listing form | Signed in |
| `POST` | `/listings` | Create a listing | Signed in |
| `GET` | `/listings/:id` | Listing details and reviews | Public |
| `GET` | `/listings/:id/edit` | Edit form | Listing owner |
| `PUT` / `DELETE` | `/listings/:id` | Update or delete a listing | Listing owner |
| `POST` | `/listings/:id/reviews` | Add a review | Signed in |
| `DELETE` | `/listings/:id/reviews/:reviewId` | Delete a review | Review author |
| `GET` / `POST` | `/signup`, `/login` | Register or authenticate | Public |
| `POST` | `/logout` | End the current session | Signed in |
| `GET` | `/wishlist` | View saved listings | Public; guest or signed in |
| `POST` | `/wishlist/get-items` | Load guest/account wishlist | Public |
| `POST` | `/wishlist/sync`, `/wishlist/add/:id`, `/wishlist/remove/:id` | Manage account wishlist | Signed in |
| `GET` | `/admin` | Account overview | Admin |
| `GET` | `/privacy`, `/terms` | Legal information | Public |
| `GET` | `/health` | Service and database health | Public |

## Security

- Passport Local and passport-local-mongoose handle authentication and credential hashing; sessions are stored in MongoDB and use HTTP-only, same-site cookies with secure cookies in production.
- CSRF tokens protect browser state changes; authentication routes are rate-limited.
- Helmet sets security headers and a per-response Content Security Policy nonce.
- Joi validates forms; multipart uploads are bounded and image signatures are checked before Cloudinary upload.
- Listing and review mutations enforce authentication, ownership, and parent-record authorization.
- Production configuration is validated before startup, and the server waits for MongoDB before listening.

## Testing

```powershell
npm test
```

Runs the Node.js built-in test suite for validation, authorization, listing workflows, security middleware, search/pagination, seeding safety, and wishlist behavior.

For MongoDB-backed integration tests, start a dedicated local MongoDB instance and use a loopback URL whose database name ends in `_test`:

```powershell
$env:TEST_MONGO_URL = "mongodb://127.0.0.1:27017/homify_test"
npm run test:integration
```

The integration suite mocks Cloudinary and only removes the records and sessions it creates. Never use a production database for tests.

## Deployment

`render.yaml` configures `npm ci`, `npm start`, and `/health` for Render. The repository also includes a Dockerfile and Docker Compose configuration. The application was smoke-tested locally, but a Docker build/run and live Render deployment were not verified during this cleanup. The supplied demo URL returned HTTP 503 when checked.

## Author

**Amit Ghugal**

B.Tech in Computer Science and Engineering

K.D.K. College of Engineering, Nagpur

[GitHub](https://github.com/AmitGhugal123)

## License

ISC, as declared in `package.json`.
