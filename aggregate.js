(function () {
  function get(object, path) {
    let current = object;
    for (const key of path) {
      if (current == null) return undefined;
      current = current[key];
    }
    return current;
  }

  function array(value) {
    return Array.isArray(value) ? value : [];
  }

  function firstArray(raw, paths) {
    for (const path of paths) {
      const value = get(raw, path);
      if (Array.isArray(value) && value.length) return value;
    }
    return [];
  }

  function text(value) {
    return value == null ? "" : String(value);
  }

  function number(value) {
    const parsed = Number(String(value).replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function yearOf(value) {
    const match = text(value).match(/^(\d{4})/);
    return match ? match[1] : "";
  }

  function dayOf(value) {
    const source = text(value);
    return /^\d{4}-\d{2}-\d{2}/.test(source) ? source.slice(0, 10) : "";
  }

  function timeOf(value) {
    const source = text(value);
    const match = source.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (match) {
      return Date.UTC(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        Number(match[4]),
        Number(match[5]),
        Number(match[6] || 0)
      );
    }
    const parsed = Date.parse(source);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function inYear(value, year) {
    return yearOf(value) === year;
  }

  function videoId(link) {
    const match = text(link).match(/\/video\/(\d+)/);
    return match ? match[1] : "";
  }

  function authorOf(url) {
    const match = text(url).match(/@([^/]+)\/video\/\d+/);
    return match ? match[1] : "";
  }

  function videoUrl(id) {
    return id ? `https://www.tiktok.com/@_/video/${id}` : "";
  }

  function median(values) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function round(value, digits) {
    const factor = 10 ** (digits || 0);
    return Math.round(value * factor) / factor;
  }

  function countTop(values, limit) {
    const counts = new Map();
    values.forEach((value) => {
      if (!value) return;
      counts.set(value, (counts.get(value) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, limit)
      .map(([value, count]) => ({ value, count }));
  }

  function latestYear(raw, lists) {
    let latest = "";
    lists.forEach((list) => {
      list.forEach((entry) => {
        const year = yearOf(entry.Date || entry.date || entry.CreateTime || entry.WatchTime || entry.TimeStamp);
        if (year && year > latest) latest = year;
      });
    });
    return latest;
  }

  function buildAuthorMap(comments) {
    const authors = {};
    comments.forEach((entry) => {
      const id = videoId(entry.originalPostUrl);
      const author = authorOf(entry.originalPostUrl);
      if (id && author && !authors[id]) authors[id] = author;
    });
    return authors;
  }

  function aggregate(raw) {
    const watchList = firstArray(raw, [
      ["Your Activity", "Watch History", "VideoList"],
      ["Watch History", "VideoList"],
      ["Your Activity", "Watch History"]
    ]);
    const commentsAll = firstArray(raw, [
      ["Comment", "Comments", "CommentsList"],
      ["Comments", "CommentsList"]
    ]);
    const sharesAll = firstArray(raw, [
      ["Your Activity", "Share History", "ShareHistoryList"],
      ["Share History", "ShareHistoryList"]
    ]);
    const repostsAll = firstArray(raw, [
      ["Your Activity", "Reposts", "RepostList"],
      ["Reposts", "RepostList"]
    ]);
    const searchesAll = firstArray(raw, [
      ["Your Activity", "Searches", "SearchList"],
      ["Searches", "SearchList"]
    ]);
    const favoritesAll = firstArray(raw, [
      ["Likes and Favorites", "Favorite Videos", "FavoriteVideoList"],
      ["Favorite Videos", "FavoriteVideoList"]
    ]);
    const likesAll = firstArray(raw, [
      ["Likes and Favorites", "Like List", "ItemFavoriteList"],
      ["Like List", "ItemFavoriteList"]
    ]);
    const loginsAll = firstArray(raw, [
      ["Your Activity", "Login History", "LoginHistoryList"],
      ["Login History", "LoginHistoryList"]
    ]);
    const adsAll = firstArray(raw, [
      ["Your Activity", "Ads Visit History", "AdsVisitHistoryList"],
      ["Ads Visit History", "AdsVisitHistoryList"]
    ]);
    const postsAll = firstArray(raw, [
      ["Post", "Posts", "VideoList"],
      ["Posts", "VideoList"]
    ]);
    const followersAll = firstArray(raw, [
      ["Profile And Settings", "Follower", "FansList"],
      ["Follower", "FansList"]
    ]);
    const followingAll = firstArray(raw, [
      ["Profile And Settings", "Following", "Following"],
      ["Following", "Following"]
    ]);
    const hashtagsAll = firstArray(raw, [
      ["Your Activity", "Hashtag", "HashtagList"],
      ["Hashtag", "HashtagList"]
    ]);
    const soundsAll = firstArray(raw, [
      ["Likes and Favorites", "Favorite Sounds", "FavoriteSoundList"],
      ["Favorite Sounds", "FavoriteSoundList"]
    ]);
    const coinsAll = firstArray(raw, [
      ["Income+ Wallet", "Coin Purchase History", "CoinPurchaseHistoryList"],
      ["Coin Purchase History", "CoinPurchaseHistoryList"]
    ]);
    const giftsAll = firstArray(raw, [
      ["Your Activity", "Purchases", "SendGifts", "SendGifts"],
      ["Purchases", "SendGifts", "SendGifts"]
    ]);
    const profileViewsAll = firstArray(raw, [
      ["Profile And Settings", "ProfileViews", "ProfileViewList"],
      ["ProfileViews", "ProfileViewList"]
    ]);

    const profileMap = get(raw, ["Profile And Settings", "Profile Info", "ProfileMap"]) || {};
    const chatHistory = get(raw, ["Direct Message", "Direct Messages", "ChatHistory"]) || {};
    const liveMap = get(raw, ["TikTok Live", "Watch Live History", "WatchLiveMap"]) || {};

    const yearCounts = {};
    watchList.forEach((entry) => {
      const year = yearOf(entry.Date);
      if (year) yearCounts[year] = (yearCounts[year] || 0) + 1;
    });
    const watchedYears = Object.keys(yearCounts).sort((left, right) => {
      return (yearCounts[right] - yearCounts[left]) || (right.localeCompare(left));
    });
    const year = watchedYears[0] || latestYear(raw, [commentsAll, sharesAll, repostsAll, favoritesAll, likesAll, searchesAll, loginsAll, adsAll, postsAll, followersAll, followingAll, profileViewsAll]) || String(new Date().getFullYear());

    const watch = watchList.filter((entry) => inYear(entry.Date, year));
    const comments = commentsAll.filter((entry) => inYear(entry.date || entry.Date, year));
    const shares = sharesAll.filter((entry) => inYear(entry.Date, year) && !text(entry.Date).startsWith("1969"));
    const reposts = repostsAll.filter((entry) => inYear(entry.Date, year));
    const searches = searchesAll.filter((entry) => inYear(entry.Date, year));
    const favorites = favoritesAll.filter((entry) => inYear(entry.Date, year));
    const likes = likesAll.filter((entry) => inYear(entry.date || entry.Date, year));
    const logins = loginsAll.filter((entry) => inYear(entry.Date, year));
    const ads = adsAll.filter((entry) => inYear(entry.CreateTime, year));
    const posts = postsAll.filter((entry) => inYear(entry.Date, year));
    const followers = followersAll.filter((entry) => inYear(entry.Date, year));
    const following = followingAll.filter((entry) => inYear(entry.Date, year));
    const sounds = soundsAll.filter((entry) => inYear(entry.Date, year));
    const coins = coinsAll.filter((entry) => inYear(entry.Date, year));
    const gifts = giftsAll.filter((entry) => inYear(entry.Date, year));
    const profileViews = profileViewsAll.filter((entry) => inYear(entry.Date, year));

    const daily = {};
    const monthly = Array(12).fill(0);
    const hourly = Array(24).fill(0);
    const watchIds = [];
    const timestamps = [];
    watch.forEach((entry) => {
      const day = dayOf(entry.Date);
      if (day) daily[day] = (daily[day] || 0) + 1;
      const month = Number(text(entry.Date).slice(5, 7));
      if (month >= 1 && month <= 12) monthly[month - 1] += 1;
      const hour = Number(text(entry.Date).slice(11, 13));
      if (hour >= 0 && hour <= 23) hourly[hour] += 1;
      const id = videoId(entry.Link || entry.link);
      if (id) watchIds.push(id);
      const timestamp = timeOf(entry.Date);
      if (timestamp) timestamps.push(timestamp);
    });

    const dailyEntries = Object.entries(daily).sort((left, right) => left[0].localeCompare(right[0]));
    const uniqueIds = new Set(watchIds);
    const watchCount = watch.length;
    const uniqueCount = uniqueIds.size;
    let repeats = Math.max(0, watchCount - uniqueCount);
    const days = dailyEntries.length;
    const maxDay = dailyEntries.reduce((best, entry) => (entry[1] > best[1] ? entry : best), ["", 0]);
    const minDay = dailyEntries.reduce((best, entry) => (entry[1] < best[1] ? entry : best), ["", Number.MAX_SAFE_INTEGER]);

    timestamps.sort((left, right) => left - right);
    const intervals = [];
    for (let index = 1; index < timestamps.length; index += 1) {
      const delta = (timestamps[index] - timestamps[index - 1]) / 1000;
      if (delta > 0) intervals.push(delta);
    }
    const hoursFor = (cap) => intervals.reduce((total, value) => total + Math.min(value, cap), 0) / 3600;
    const hoursBase = hoursFor(120);
    const hoursLow = hoursFor(60);
    const hoursHigh = hoursFor(300);
    const medianInterval = median(intervals);
    const coverage = intervals.length ? Math.round((intervals.filter((value) => value <= 120).length / intervals.length) * 100) : 0;
    const sameSecondShare = timestamps.length > 1 ? Math.round(((timestamps.length - 1 - intervals.length) / (timestamps.length - 1)) * 100) : 0;
    const nightShare = watchCount ? round((hourly.slice(0, 6).reduce((total, value) => total + value, 0) / watchCount) * 100, 1) : 0;

    const authorMap = buildAuthorMap(commentsAll);
    const repeatCounts = new Map();
    watchIds.forEach((id) => repeatCounts.set(id, (repeatCounts.get(id) || 0) + 1));
    repeats = Array.from(repeatCounts.values()).reduce((total, count) => total + Math.max(0, count - 1), 0);
    const topRepeats = Array.from(repeatCounts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, 8)
      .map(([id, count]) => ({
        id,
        count,
        author: authorMap[id] || "",
        title: "",
        url: videoUrl(id)
      }));

    const shareCounts = new Map();
    shares.forEach((entry) => {
      const id = videoId(entry.Link || entry.link);
      if (id) shareCounts.set(id, (shareCounts.get(id) || 0) + 1);
    });
    const topShared = Array.from(shareCounts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, 5)
      .map(([id, count]) => ({
        id,
        count,
        author: authorMap[id] || "",
        title: "",
        url: videoUrl(id)
      }));

    const shareMethods = countTop(shares.map((entry) => text(entry.Method)).filter(Boolean), 5);
    const shareDays = {};
    shares.forEach((entry) => {
      const day = dayOf(entry.Date);
      if (day) shareDays[day] = (shareDays[day] || 0) + 1;
    });
    const shareMaxDay = Object.entries(shareDays).sort((left, right) => right[1] - left[1])[0] || ["", 0];

    const repostDays = {};
    reposts.forEach((entry) => {
      const day = dayOf(entry.Date);
      if (day) repostDays[day] = (repostDays[day] || 0) + 1;
    });
    const repostMaxDay = Object.entries(repostDays).sort((left, right) => right[1] - left[1])[0] || ["", 0];
    const repostIds = new Set(reposts.map((entry) => videoId(entry.Link || entry.link)).filter(Boolean));

    const rawTerms = searches.map((entry) => text(entry.SearchTerm).trim()).filter(Boolean);
    const terms = rawTerms.filter((term) => /[\p{L}\p{N}]/u.test(term));
    const termCounts = countTop(terms.map((term) => term.toLowerCase()), 8);
    const searchLongest = rawTerms.reduce((longest, term) => (term.length > longest.length ? term : longest), "");

    const commentTexts = comments.map((entry) => text(entry.comment)).filter((value) => value && value !== "N/A");
    const mentionValues = [];
    commentTexts.forEach((value) => {
      const matches = value.matchAll(/@([A-Za-z0-9_.]+)/g);
      for (const match of matches) {
        if (match[1].length > 1) mentionValues.push(match[1].toLowerCase());
      }
    });

    const messageRows = [];
    const chatCounts = new Map();
    Object.entries(chatHistory).forEach(([thread, messages]) => {
      const name = thread.replace("Chat History with ", "").replace(/:$/, "");
      array(messages).forEach((message) => {
        if (inYear(message.Date, year)) {
          messageRows.push(message);
          chatCounts.set(name, (chatCounts.get(name) || 0) + 1);
        }
      });
    });
    const handle = text(profileMap.userName);
    const sentMessages = messageRows.filter((message) => text(message.From).toLowerCase() === handle.toLowerCase()).length;
    const linkedMessages = messageRows.filter((message) => /https?:\/\//.test(text(message.Content))).length;
    const topChats = Array.from(chatCounts.entries())
      .sort((left, right) => right[1] - left[1])
      .slice(0, 5)
      .map(([name, count]) => ({ name, count }));

    const lives = Object.values(liveMap).filter((entry) => entry && inYear(entry.WatchTime, year));

    const loginDevices = countTop(logins.map((entry) => text(entry.DeviceModel)).filter(Boolean), 1);
    const loginSystems = countTop(logins.map((entry) => text(entry.DeviceSystem)).filter(Boolean), 1);
    const loginCarriers = countTop(logins.map((entry) => text(entry.Carrier)).filter(Boolean), 1);
    const mobileLogins = logins.filter((entry) => ["mobile", "4G", "5G"].includes(text(entry.NetworkType))).length;

    const adDomains = [];
    ads.forEach((entry) => {
      const match = text(entry.AdLink).match(/^https?:\/\/(?:www\.)?([^/]+)/);
      if (match && !/tiktok|instantpage|byteoversea|bytedance/i.test(match[1])) adDomains.push(match[1]);
    });
    const adTitles = countTop(ads.map((entry) => text(entry.AdTitle)).filter(Boolean), 4);

    const postLikes = posts.reduce((total, entry) => total + number(entry.Likes), 0);
    const bestPost = posts.reduce((best, entry) => (number(entry.Likes) > number(best.Likes) ? entry : best), { Likes: 0 });
    const hashtags = hashtagsAll.map((entry) => text(entry.HashtagName)).filter(Boolean);
    const coinsRecharged = coins.filter((entry) => text(entry.Type) === "Recharge").reduce((total, entry) => total + number(entry.CoinAmount), 0);
    const coinsSpent = coins.filter((entry) => text(entry.Type) === "Gift Sent").reduce((total, entry) => total + number(entry.CoinAmount), 0);
    const giftCoins = gifts.reduce((total, entry) => total + number(entry.GiftAmount), 0);

    const allDates = [];
    watch.forEach((entry) => allDates.push(dayOf(entry.Date)));
    comments.forEach((entry) => allDates.push(dayOf(entry.date || entry.Date)));
    shares.forEach((entry) => allDates.push(dayOf(entry.Date)));
    reposts.forEach((entry) => allDates.push(dayOf(entry.Date)));
    searches.forEach((entry) => allDates.push(dayOf(entry.Date)));
    logins.forEach((entry) => allDates.push(dayOf(entry.Date)));
    ads.forEach((entry) => allDates.push(dayOf(entry.CreateTime)));
    const validDates = allDates.filter(Boolean).sort();
    const periodStart = validDates[0] || `${year}-01-01`;
    const periodEnd = validDates[validDates.length - 1] || `${year}-12-31`;

    const profile = {
      name: text(profileMap.displayName) || "TikTok",
      handle,
      region: text(profileMap.accountRegion),
      followers: number(profileMap.followerCount),
      following: number(profileMap.followingCount),
      likesReceived: number(profileMap.likesReceived)
    };

    const hours = hoursBase;
    const summary = {
      v: 1,
      y: year,
      t: watchCount,
      u: uniqueCount,
      r: repeats,
      h: Math.round(hours),
      m: messageRows.length,
      s: rawTerms.length,
      c: comments.length,
      sh: shares.length,
      rp: reposts.length,
      tr: topRepeats[0] ? { c: topRepeats[0].count, a: topRepeats[0].author } : null,
      ht: hashtags.slice(0, 5)
    };

    return {
      version: 1,
      period: { year, start: periodStart, end: periodEnd },
      profile,
      watch: {
        total: watchCount,
        unique: uniqueCount,
        repeats,
        perDay: days ? round(watchCount / days, 1) : 0,
        days,
        from: dailyEntries[0] ? dailyEntries[0][0] : "",
        to: dailyEntries[dailyEntries.length - 1] ? dailyEntries[dailyEntries.length - 1][0] : "",
        maxDay: { date: maxDay[0], count: maxDay[1] },
        minDay: { date: minDay[0], count: minDay[1] === Number.MAX_SAFE_INTEGER ? 0 : minDay[1] },
        monthly,
        hourly,
        daily: dailyEntries,
        topRepeats,
        uniqueIds: uniqueCount,
        sameSecondShare
      },
      watchTime: {
        base: Math.round(hoursBase),
        low: Math.round(hoursLow),
        high: Math.round(hoursHigh),
        perDay: days ? round(hoursBase / days, 1) : 0,
        intervals: intervals.length,
        median: round(medianInterval, 1),
        coverage,
        cap: 120,
        nightShare,
        months: monthly.map((count) => (watchCount ? Math.round((count / watchCount) * hoursBase) : 0))
      },
      shares: {
        total: shares.length,
        unique: shareCounts.size,
        methods: shareMethods,
        maxDay: { date: shareMaxDay[0], count: shareMaxDay[1] },
        top: topShared,
        from: shares.length ? shares.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] : "",
        to: shares.length ? shares.map((entry) => dayOf(entry.Date)).filter(Boolean).sort().slice(-1)[0] : ""
      },
      reposts: {
        total: reposts.length,
        unique: repostIds.size,
        maxDay: { date: repostMaxDay[0], count: repostMaxDay[1] },
        from: reposts.length ? reposts.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] : "",
        to: reposts.length ? reposts.map((entry) => dayOf(entry.Date)).filter(Boolean).sort().slice(-1)[0] : ""
      },
      searches: {
        total: rawTerms.length,
        unique: new Set(rawTerms.map((term) => term.toLowerCase())).size,
        top: termCounts.map((entry) => ({ term: entry.value, count: entry.count })),
        longest: searchLongest,
        from: searches.length ? searches.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] : ""
      },
      comments: {
        total: comments.length,
        text: commentTexts.length,
        mentions: countTop(mentionValues, 5).map((entry) => ({ name: entry.value, count: entry.count })),
        from: comments.length ? comments.map((entry) => dayOf(entry.date || entry.Date)).filter(Boolean).sort()[0] : ""
      },
      messages: {
        total: messageRows.length,
        chats: chatCounts.size,
        sent: sentMessages,
        links: linkedMessages,
        top: topChats,
        from: messageRows.length ? messageRows.map((message) => dayOf(message.Date)).filter(Boolean).sort()[0] : "",
        to: messageRows.length ? messageRows.map((message) => dayOf(message.Date)).filter(Boolean).sort().slice(-1)[0] : ""
      },
      live: {
        total: lives.length,
        from: lives.length ? lives.map((entry) => dayOf(entry.WatchTime)).filter(Boolean).sort()[0] : "",
        to: lives.length ? lives.map((entry) => dayOf(entry.WatchTime)).filter(Boolean).sort().slice(-1)[0] : ""
      },
      logins: {
        total: logins.length,
        device: loginDevices[0] ? loginDevices[0].value : "",
        os: loginSystems[0] ? loginSystems[0].value : "",
        carrier: loginCarriers[0] ? loginCarriers[0].value : "",
        mobileShare: logins.length ? Math.round((mobileLogins / logins.length) * 100) : 0,
        from: logins.length ? logins.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] : "",
        to: logins.length ? logins.map((entry) => dayOf(entry.Date)).filter(Boolean).sort().slice(-1)[0] : ""
      },
      ads: {
        total: ads.length,
        domains: countTop(adDomains, 5).map((entry) => ({ name: entry.value, count: entry.count })),
        titles: adTitles.map((entry) => entry.value),
        from: ads.length ? ads.map((entry) => dayOf(entry.CreateTime)).filter(Boolean).sort()[0] : ""
      },
      posts: {
        total: posts.length,
        likes: postLikes,
        best: number(bestPost.Likes),
        from: posts.length ? posts.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] : ""
      },
      social: {
        followers: profile.followers,
        following: profile.following,
        likesReceived: profile.likesReceived,
        newFollowers: followers.length,
        newFollowing: following.length,
        profileViews: profileViews.length
      },
      taste: {
        hashtags: hashtags.slice(0, 24),
        favorites: favorites.length,
        likes: likes.length,
        sounds: sounds.length,
        topShared
      },
      side: {
        coinsRecharged,
        coinsSpent,
        giftCoins,
        gifts: gifts.length
      },
      quality: {
        hasWatch: watchCount > 0,
        hasMessages: messageRows.length > 0,
        hasSearches: rawTerms.length > 0,
        hasComments: comments.length > 0,
        hasShares: shares.length > 0,
        hasReposts: reposts.length > 0,
        hasLive: lives.length > 0,
        hasLogins: logins.length > 0,
        hasAds: ads.length > 0,
        hasPosts: posts.length > 0,
        hasTaste: hashtags.length > 0 || favorites.length > 0 || likes.length > 0,
        partial: {
          shares: Boolean(shares.length && shares.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] > `${year}-03-01`),
          likes: Boolean(likes.length && likes.map((entry) => dayOf(entry.date || entry.Date)).filter(Boolean).sort()[0] > `${year}-03-01`),
          logins: Boolean(logins.length && logins.map((entry) => dayOf(entry.Date)).filter(Boolean).sort()[0] > `${year}-03-01`),
          live: Boolean(lives.length && lives.map((entry) => dayOf(entry.WatchTime)).filter(Boolean).sort()[0] > `${year}-03-01`)
        }
      },
      summary
    };
  }

  self.aggregateTikTok = aggregate;
})();
