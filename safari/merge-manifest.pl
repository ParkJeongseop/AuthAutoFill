#!/usr/bin/perl
# Safari용 manifest.json 생성 (확장 타깃의 "Merge Safari Manifest" 빌드 단계에서 실행).
# 공용 manifest.json에 Safari 전용 설정(manifest.safari.json)을 덧씌운다.
# 배열(permissions 등)은 합치고, 그 밖의 키는 Safari 쪽 값으로 바꾼다.
# 사용법: merge-manifest.pl <공용 manifest> <Safari 덧씌움> <출력>
use strict;
use warnings;
use JSON::PP;

my ($base_path, $overlay_path, $out_path) = @ARGV;
die "usage: merge-manifest.pl <base> <overlay> <output>\n" unless defined $out_path;

sub read_json {
    my ($path) = @_;
    open(my $fh, '<:raw', $path) or die "$path: $!\n";
    local $/;
    return decode_json(<$fh>);
}

my $manifest = read_json($base_path);
my $overlay = read_json($overlay_path);

for my $key (keys %$overlay) {
    if (ref $overlay->{$key} eq 'ARRAY' && ref $manifest->{$key} eq 'ARRAY') {
        my %seen = map { $_ => 1 } @{ $manifest->{$key} };
        push @{ $manifest->{$key} }, grep { !$seen{$_}++ } @{ $overlay->{$key} };
    } else {
        $manifest->{$key} = $overlay->{$key};
    }
}

open(my $out, '>:raw', $out_path) or die "$out_path: $!\n";
print $out JSON::PP->new->utf8->canonical->pretty->encode($manifest);
close($out);
