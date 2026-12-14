# Lead Finder – Setup Guide for Ben

Lead Finder finds small US businesses (for example covered patio builders), looks up the
email address they publish on their own website, and hands them to your GoHighLevel
email sequence. Nothing is sent until you click **Send**.

Plan about one hour for the one-time setup. Steps 1–3 happen outside the app.

---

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
2. Double-click it. The first time, macOS may say it cannot check the app.
   Then open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**.
3. Your browser opens with Lead Finder. Everything runs on your Mac.
4. To stop the app, click **Quit** (top right).

## 5. Settings in the app (one time)

Open **Settings** and fill in:

- GoHighLevel token, Location ID, Workflow ID → click **Test connection**
- Sending address (on your own domain) and reply-to (your Gmail is fine)
- **Postal address** (required by US law; Send stays locked without it)
- Tick the two boxes only if they are true: SPF/DKIM/DMARC are set up, and every workflow
  email has an unsubscribe link
- Messages: edit the subject and texts if you want. `{City}` is filled in automatically.

Click **Save settings**. Token and settings stay on this Mac only.

## 6. Daily use

1. **Search**: choose the industry (default "covered patios") and the state, enter a few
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
