// Copyright (C) 2020 - present Juergen Zimmermann, Hochschule Karlsruhe
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program. If not, see <https://www.gnu.org/licenses/>.

export const corsOptions = {
  // Access-Control-Allow-Origin (nur Requests von origin zulassen)
  origin: [
    // Angular mit devserver
    'https://localhost:4200',
    // React mit Vite und devserver
    'https://localhost:5173',
    // Keycloak
    'https://localhost:8843',
  ],
  // origin: true,

  // Access-Control-Allow-Methods
  allowMethods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'QUERY'],
  // Access-Control-Allow-Headers
  allowHeaders: [
    'Origin',
    'Accept',
    'Content-Type',
    'Authorization',
    'Allow',
    'Content-Length',
    'Date',
    'If-Match',
    'If-None-Match',
    'sec-fetch-mode',
    'sec-fetch-site',
    'sec-fetch-dest',
  ],
  // Access-Control-Max-Age: 24 * 60 * 60
  maxAge: 86_400,
  // Access-Control-Expose-Headers
  exposeHeaders: [
    'Content-Type',
    'Content-Length',
    'ETag',
    'Location',
    'Date',
    'Last-Modified',
    'Access-Control-Allow-Origin',
    'Content-Security-Policy',
    'Strict-Transport-Security',
    'X-Content-Type-Options',
  ],
};
