"""The three networks. All take (points [B,21,3], crop [B,3,H,W]) and use the part they need."""

import torch
from torch import nn
from torchvision.models import MobileNet_V3_Small_Weights, mobilenet_v3_small

N = 32
MEAN = (0.485, 0.456, 0.406)
STD = (0.229, 0.224, 0.225)


class PointEncoder(nn.Module):
    """A small transformer that reads the 21 joints of the hand as 21 tokens."""

    def __init__(self, width=96, depth=4, heads=4, drop=0.1):
        super().__init__()
        self.embed = nn.Linear(3, width)
        self.joint = nn.Parameter(torch.randn(1, 21, width) * 0.02)
        self.summary = nn.Parameter(torch.zeros(1, 1, width))
        layer = nn.TransformerEncoderLayer(width, heads, width * 3, drop, "gelu", batch_first=True, norm_first=True)
        self.layers = nn.TransformerEncoder(layer, depth, enable_nested_tensor=False)
        self.norm = nn.LayerNorm(width)

    def forward(self, points):
        x = self.embed(points) + self.joint
        x = torch.cat([self.summary.expand(len(x), -1, -1), x], 1)
        return self.norm(self.layers(x)[:, 0])


class PhotoEncoder(nn.Module):
    """MobileNetV3-small. Starts from ImageNet weights and is then trained on hand crops."""

    def __init__(self, pretrained=True):
        super().__init__()
        self.body = mobilenet_v3_small(weights=MobileNet_V3_Small_Weights.IMAGENET1K_V1 if pretrained else None)
        self.body.classifier = nn.Identity()
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD).view(1, 3, 1, 1))

    def forward(self, crop):
        return self.body((crop - self.mean) / self.std)


class PointNet(nn.Module):
    def __init__(self, signs=N, **_):
        super().__init__()
        self.points = PointEncoder()
        self.head = nn.Linear(96, signs)

    def forward(self, points, crop=None):
        return self.head(self.points(points))


class PhotoNet(nn.Module):
    def __init__(self, pretrained=True):
        super().__init__()
        self.photo = PhotoEncoder(pretrained)
        self.head = nn.Sequential(nn.Dropout(0.3), nn.Linear(576, N))

    def forward(self, points, crop):
        return self.head(self.photo(crop))


class JointNet(nn.Module):
    """Both views. In training one view is sometimes blanked, so neither becomes a crutch."""

    def __init__(self, pretrained=True, blank=0.15):
        super().__init__()
        self.points, self.photo, self.blank = PointEncoder(), PhotoEncoder(pretrained), blank
        self.head = nn.Sequential(nn.Linear(96 + 576, 192), nn.GELU(), nn.Dropout(0.3), nn.Linear(192, N))

    def forward(self, points, crop):
        a, b = self.points(points), self.photo(crop)
        if self.training and self.blank:
            r = torch.rand(len(a), 1, device=a.device)
            a = a * (r > self.blank)
            b = b * (r < 1 - self.blank)
        return self.head(torch.cat([a, b], 1))


MODELS = {"points": PointNet, "photo": PhotoNet, "joint": JointNet}
