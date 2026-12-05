# Backlink Checker (Chrome Extension)

Shows the backlinks pointing to the website you're on: Domain Authority, total backlinks, total linking domains, and the top linking websites with their authority and dofollow/nofollow status. Filter the list and export it to CSV.

## Install
1. Unzip this folder.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `backlink-checker` folder.
4. Pin the extension from the puzzle-piece menu.

## Set up the API token
1. Sign in at moz.com and open **moz.com/api/dashboard** (the free API plan, no credit card needed).
2. Click **Add Token** and copy the token.
3. Click the extension, then the ⚙ icon, paste the token, and Save.

## Use
Open any site (e.g. 7starmarketplace.com), click the extension, choose **Whole domain** or **This page only**, and hit **Check**. Each check shows your totals plus the top 10 linking websites (one row per website), sorted by Domain Authority. Each check uses 2 API requests.

Note: the free Moz API plan has a small monthly quota, so each check uses some of it. To show more links per check on a paid plan, raise `LIMIT` at the top of `popup.js`.
