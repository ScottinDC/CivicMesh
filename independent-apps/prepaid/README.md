# Meal Drop

One discounted meal at a time. Buy ahead, then pick it up at the kitchen. The menu, ingredients, allergens, total price and pickup window are visible before checkout. Everyone gets the same meal. There are no substitutions, delivery options or tips.

**Local pilot only.** The restaurant, menu and prices are fictional. Each browser session starts with $15 in demo credit. No cards, real charges, payouts or cash refunds are involved. Closing the server erases all local orders and balances.

## Try a complete order in one browser

With Node 24, run this from the repository root.

```sh
node independent-apps/server.mjs prepaid
```

1. Open [Meal Drop](http://127.0.0.1:4284/). Pick **3 meals** at $5 each and select **Prepay with demo credit**. Those three meals meet the group minimum. Check **My orders** for the receipt.
2. Open **Kitchen** in the same tab. Enter the private team code printed in the terminal. Open **Practice the next step** and choose **Skip to cutoff**. This advances time for the entire practice run.
3. Go to **My orders**. Note your order reference and six-digit pickup code. Return to **Kitchen** and choose **Practice the next step → Start pickup**.
4. Enter the code beside the matching reference and choose **Confirm pickup**. The code works once. Check **My orders** for **Collected**.
5. Choose **End pickup** in the practice controls to post the next deal. The kitchen chooses one preset meal, a price and a quantity. Choose **Lock team access** when done. Stop with Ctrl-C.

To try a refund, restart with a fresh balance, buy one meal and skip to cutoff. With fewer than three meals prepaid, the app returns all credit on the next page load or action. You can also cancel your own order before cutoff to free the meals immediately.

## How the deal works

- The initial offer has 12 portions. Each browser session can have one active order of up to three meals per deal, subject to available credit and stock. Keep the same browser session for your receipt.
- Orders close at 3:30 PM on pickup day. The final count determines whether the deal goes ahead. If it does, buyers can see their code in **My orders**. Refresh the page to see changes.
- Pickup runs from 5:30 PM until 6:30 PM, using the server’s local time. Missed pickups remain paid. If the kitchen cancels the deal, the app refunds every uncollected order. Collected meals stay paid.
- The app calculates totals in cents from the posted price. The order itself records the debit. Canceling releases the credit once. Starting a new session creates another practice balance. This is unsuitable for real funds or public access.

## Optional CivicMesh connection

Meal Drop runs separately from the dashboard and plugins. Checkout, cancellation and pickup work offline and never contact CivicMesh.

Follow the [organization setup](../README.md#optional-organization-handoff) with a separate **Food → Requests only** grant. Set `CIVICMESH_NODE_URL` and `PREPAID_REQUEST_TOKEN` privately for this process. Use a disposable node that supports that scope. Leave the connection off on older nodes. Practice time controls are disabled while connected.

Before cutoff, unlock **Kitchen → Request separate partner capacity**. Choose 1–20 meals and submit for review. Only an explicit team action sends a request. It carries a random retry key, `prepared_meals`, unit `meal`, the chosen quantity, Alameda and the one-hour pickup window. The menu, sales, buyer details, credit, orders and codes stay local.

The node applies both organizations’ filters and staff review. Customers never see supplier identities or inventories. A partner request does not change the deal minimum, stock or payment status. Track it separately on the staff desk, including if the deal is canceled. Retry a lost reply with the same quantity before cutoff, and check the desk before restarting.
