package com.library.repository;

import com.library.entity.Member;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface MemberRepository extends JpaRepository<Member, Long> {
    boolean existsByMembershipNumber(String membershipNumber);
    boolean existsByMembershipNumberAndMemberIdNot(String membershipNumber, Long memberId);
    boolean existsByEmail(String email);
    boolean existsByEmailAndMemberIdNot(String email, Long memberId);
    List<Member> findByMemberStatus(Member.MemberStatus memberStatus);
    List<Member> findByFullNameContainingIgnoreCaseOrMembershipNumberContainingIgnoreCaseOrEmailContainingIgnoreCase(
            String fullName, String membershipNumber, String email);
}
