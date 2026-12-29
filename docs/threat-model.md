# Threat model

- **Last revealer and strategic withholding:** A participant can compute the seed with and without their secret and choose a preferred outcome. A threshold does not remove this choice. Withholding can also force failure.
- **Collusion and Sybils:** Multiple accounts may belong to one actor; colluders can coordinate reveals. The registry cannot establish identity.
- **Malicious creators:** Creators control the roster and can publish only favorable rounds. Independently monitor all creation and failure events and establish roster governance outside the protocol.
- **Weak or leaked secrets:** Predictable secrets expose future contributions. Use a CSPRNG and private offline recovery storage.
- **Copying and replay:** Domain separation binds commitments to participant, round, chain and deployment. Copied hashes cannot be opened by another participant without a preimage.
- **Front running and censorship:** Observers can see pending reveals and block producers can delay transactions. Submit early; deadlines are strict.
- **Timestamp uncertainty:** Block producers influence timestamps within consensus limits. Avoid last-second submissions.
- **Reorganizations:** Recent blocks and receipts can change. Pin reads to a block and wait for confirmations.
- **RPC manipulation:** A dishonest endpoint can fabricate state. Compare independent nodes and verify the block hash against a trusted chain.
- **Selective publication:** Failed and successful rounds are publicly enumerable, but an organizer can direct attention to a preferred round.
- **Failed-round denial of service:** A sufficiently large coalition can withhold reveals to prevent the threshold. There is no fallback or reset.

Synthetic example: two participants reveal and meet a threshold of two. A third computes both resulting panels before deciding whether to reveal. Both outcomes follow the protocol. The Security page lets readers switch between these outcomes.
