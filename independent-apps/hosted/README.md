# Porchlight

Practice a small hosted dinner using fictional locations. Run `node independent-apps/server.mjs hosted` from the repository root and open [Porchlight](http://127.0.0.1:4283/).

1. A host selects **Host a dinner**, chooses a menu, neighborhood, date and capacity, and submits for review.
2. A different practice participant unlocks **Review** with the terminal code. A host cannot approve their own dinner. Use independent browser sessions for different roles.
3. A guest requests a seat. Under **Host a dinner**, the host invites the guest by reservation reference. Review staff simulate the hosts of preloaded tables.
4. The guest accepts in **My invitations**. Only then does the guest see a fictional meeting point. An invitation holds one seat. Either side can cancel.
5. **Report and block dinner** pauses the event, hides its meeting point and cancels outstanding reservations. Review staff can close the reported dinner. This is a demo safeguard, with no real-world moderation team.

Real home hosting is disabled. No address input is provided. Before considering a live service, arrange host screening, identity and age controls, participant blocking, staffed moderation and emergency procedures. The optional Gather grant must be separate from the restaurant app. [Setup and privacy](../)
