"""Records how the network sorts hands while it learns, for the website's "How it learned" picture."""

import numpy as np
import torch

EPOCHS_SHOWN = (0, 1, 2, 3, 4, 6, 8, 12, 18, 28, 45, 80)


class Watch:
    """Keeps the network's 96 number summary of the same few unseen hands at chosen moments."""

    def __init__(self, data, unseen, each=8, seed=0):
        rng = np.random.default_rng(seed)
        label, found = data["label"], data["found"]
        pick = []
        for k in np.unique(label):
            have = unseen[(label[unseen] == k) & found[unseen]]
            pick += rng.choice(have, min(each, len(have)), replace=False).tolist()
        self.points, self.label = torch.from_numpy(data["points"][pick]), label[pick]
        self.epochs, self.summaries, self.accuracy = [], [], []

    @torch.no_grad()
    def __call__(self, epoch, net, scores):
        if scores:
            self.accuracy.append(scores["accuracy"])
        if epoch in EPOCHS_SHOWN:
            net.eval()
            dev = next(net.parameters()).device
            self.epochs.append(epoch)
            self.summaries.append(net.points(self.points.to(dev)).cpu().numpy())

    def maps(self, seed=0) -> dict:
        """One flat map per moment (t-SNE). Each starts from the one before, so a hand can be followed."""
        from sklearn.manifold import TSNE

        spots, maps = "pca", []
        for x in self.summaries:
            x = (x - x.mean(0)) / (x.std() + 1e-9)
            flat = TSNE(2, perplexity=12, init=spots, random_state=seed).fit_transform(x)
            flat -= flat.mean(0)
            spots = (flat / flat.std() * 1e-2).astype(np.float32)
            maps.append(np.round(flat / np.abs(flat).max() * 500).astype(int).reshape(-1).tolist())
        return {"epochs": self.epochs, "accuracy": self.accuracy, "labels": self.label.tolist(), "maps": maps}
