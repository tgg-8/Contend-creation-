# Lead Finder – Guide for Ben

Lead Finder has two parts:

- **Google Maps Scraper** (use it now): paste or upload a list of US cities, click **Start**,
  and get CSV files with business name, phone, website and city in the folder
  **Contractors – City Scraper** on your Desktop.
- **Email outreach** (for later): sends found businesses into a GoHighLevel email sequence.
  You can ignore it until you need it. Its setup starts at "Part 2" below.

---

# Part 1: Google Maps Scraper (5 minutes)

## Install (one time)

1. You need **Google Chrome** on your Mac (you already use it).
2. Unzip **Lead Finder (Mac).zip** and drag **Lead Finder** into your Applications folder.
3. Double-click it. The first time, macOS may say it cannot check the app.
   Then open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**.
4. Your browser opens with Lead Finder on the **Google Maps Scraper** tab.

## Use it

1. **Cities:** paste your cities, one per line, best as `City, ST` (for example `Fairhope, AL`).
   Or click **Choose File** and upload a list (.txt with one city per line, or a .csv with
   `city` and `state` columns).
2. **Search terms:** already set to `covered patio contractor {city}`. `{city}` is replaced by
   each city. Add more lines for more categories (for example `pergola builder {city}`).
3. Click **Start**. A separate Chrome window opens and searches Google Maps city by city.
   Leave that window open; you can keep working in other windows.
4. Watch the progress. Every business is saved right away, so nothing is lost if you stop.
5. When it says **Finished**, click **Open folder**. Your CSV file is in
   **Desktop → Contractors – City Scraper**. It opens in Excel, Numbers or Google Sheets.

Columns: Business Name, Phone, Website, City, State, Address, Searched City, Search Query,
Google Maps URL.

## Good to know

- **Speed:** it works at a normal human pace, roughly 3–5 minutes per city. 100 cities take
  several hours, so start it and let it run (for example overnight, Mac plugged in and
  not sleeping).
- **Stop / Resume:** click **Stop** anytime. Click **Resume** later, even after restarting the
  Mac, and it continues where it stopped.
- **Duplicates:** businesses that show up in several cities are saved only once. With
  "Skip businesses already saved in earlier CSV files" ticked, new runs only add new businesses.
- **"Are you a robot?" check:** if Google shows one, the app tells you. Solve it in the Chrome
  window and the scraper continues by itself. If it happens often, run fewer cities at a time.
- **Max. businesses per search:** Google Maps shows up to about 120 results per search;
  60 is a good default.
- Google's terms do not allow automated collection from Google Maps. Use it with that in mind,
  keep the pace moderate, and only use the data for your own outreach.

---

# Part 2: Email outreach (later)

## 1. Sending domain (one time, most important)

Never send this outreach from Gmail. Use your own domain.

1. Buy a separate domain for outreach, e.g. `outdoorlivingscaled.com` (about $10–20/year).
   Do not use the domain of your main website.
2. In GoHighLevel, create a **separate sub-account** just for this outreach.
3. In that sub-account: **Settings → Email Services → Dedicated Domain**. Add a sending
   subdomain such as `mail.outdoorlivingscaled.com` and copy the DNS records GoHighLevel
   shows (SPF, DKIM) into your domain provider.
4. Add a DMARC record at your domain provider, for example:
   `_dmarc` TXT `v=DMARC1; p=none; rua=mailto:you@outdoorlivingscaled.com`
5. Wait until GoHighLevel shows the domain as verified.

## 2. Email sequence in GoHighLevel (one time)

Create the workflow **Outdoor Living Outreach**:

1. Trigger: none needed (the app adds contacts to the workflow directly).
2. **Send Email**
   - From: `Ben <ben@outdoorlivingscaled.com>` (your sending domain)
   - Reply-to: `Seidenstuecker.ben@gmail.com`
   - Subject: `{{contact.outreach_subject}}`
   - Body: `{{contact.outreach_message_1}}` and below it an **unsubscribe link**
     (in the email editor: Insert → Unsubscribe link).
3. **Wait** 3 days → **Send Email** with body `{{contact.outreach_message_2}}` + unsubscribe link.
4. **Wait** 4 days → **Send Email** with body `{{contact.outreach_message_3}}` + unsubscribe link.
5. Workflow settings: turn on **Stop on response** (the sequence stops when they reply).
   Unsubscribed contacts are blocked from email automatically by GoHighLevel.
6. Save and **Publish**. Copy the **Workflow ID** from the browser address bar
   (the long code after `/workflow/`).

The custom fields `Outreach Subject` and `Outreach Message 1/2/3` are created by the app
the first time you click "Test connection".

Second small workflow **Email problems → tags** (lets the app pause itself):
- Trigger **Email Events** → event *Bounced* → action **Add Tag** `bounced`
- Trigger **Email Events** → event *Complained* (spam) → action **Add Tag** `spam-complaint`
- Trigger **Email Events** → event *Unsubscribed* → action **Add Tag** `unsubscribed`

Do not add SMS or call steps. These businesses only get email.

## 3. GoHighLevel access token (one time)

In the outreach sub-account: **Settings → Private Integrations → Create new integration**.
Name it "Lead Finder" and tick these scopes:

- View Contacts, Edit Contacts (`contacts.readonly`, `contacts.write`)
- View Tags, Edit Tags (`locations/tags.readonly`, `locations/tags.write`)
- View Custom Fields, Edit Custom Fields (`locations/customFields.readonly`, `locations/customFields.write`)

Copy the token right away; GoHighLevel shows it only once. Your **Location ID** is in
**Settings → Business Profile**.

## 4. Install and start the app

1. Unzip **Lead Finder (Mac).zip** and drag **Lead Finder** into your Applications folder.
2. Start it as described in Part 1. Everything runs on your Mac.
3. To stop the app, click **Quit** (top right).

## 5. Settings in the app (one time)

Open **Settings** and fill in:

- GoHighLevel token, Location ID, Workflow ID → click **Test connection**
- Sending address (on your own domain) and reply-to (your Gmail is fine)
- **Postal address** (required by US law; Send stays locked without it)
- Tick the two boxes only if they are true: SPF/DKIM/DMARC are set up, and every workflow
  email has an unsubscribe link
- Messages: edit the subject and texts if you want. `{City}` is filled in automatically.

Click **Save settings**. Token and settings stay on this Mac only.

## 6. Daily use (email outreach)

1. **Search** (under "Email outreach"): choose the industry (default "covered patios") and the state, enter a few
   small cities (or load a text file, one city per line), click **Search**.
2. **Review & Send**: check the list and the message preview. Untick anyone you do not want.
3. Click **Send** and confirm. The contacts appear in GoHighLevel with the tags
   `usa`, time zone (e.g. `central`), industry and city, and the sequence starts.

The app sends slowly on purpose: 20 emails on the first day, then about 15% more per
sending day, up to 500 per day (follow-ups count too). It pauses by itself if bounces go
above 3% or spam complaints above 0.1%. Check **History → Check now** once a day.

## Rules you must keep

- Email only. Never call or text these businesses. (SMS only to people who clearly agreed.)
- Never tick "I confirm all contacts have consented" anywhere. These businesses have not
  consented to anything.
- Anyone who asks to stop goes on the **Do-not-contact** list (unsubscribes are added
  automatically).
- Your subject and sender name must be honest.

## If the app cannot connect to GoHighLevel

Use **Export CSV instead** on the Review page. You get a CSV file and an import checklist.
Follow the checklist and leave every consent box unticked.

## Where the data comes from

Businesses come from OpenStreetMap (© OpenStreetMap contributors, ODbL). The email address
is only taken if the business publishes it on its own website. The app never guesses
addresses and respects websites that block automated visits.
Fewer results than expected? Use a larger radius, more cities, or load your own company
list (CSV with name, website, city) under Search.
